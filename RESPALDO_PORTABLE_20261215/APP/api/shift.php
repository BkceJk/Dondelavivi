<?php
require __DIR__ . '/db.php';
require_once __DIR__ . '/closure_notifications.php';
require_once __DIR__ . '/staff_access.php';
require_once __DIR__ . '/business_day.php';

try {
    $pdo = db();
    $method = $_SERVER['REQUEST_METHOD'];
    $action = $_GET['action'] ?? '';

    if ($method === 'GET') {
        send_json(setting_get($pdo, 'shift_state', [
            'open' => false,
            'openingCash' => 0,
            'openedAt' => null,
            'lastClosedAt' => null,
            'businessDate' => business_day_key(),
        ]));
    }

    if ($method === 'POST' && $action === 'open') {
        $input = json_input();
        $actor = staff_actor($pdo);
        $shift = [
            'open' => true,
            'openingCash' => (int) ($input['openingCash'] ?? 0),
            'openedAt' => date('c'),
            'businessDate' => business_day_key(),
            'lastClosedAt' => $input['lastClosedAt'] ?? null,
            'openedBy' => $actor,
        ];
        setting_set($pdo, 'shift_state', $shift);
        staff_log($pdo, $actor, 'shift.opened', 'shift', date('Y-m-d'), ['openingCash' => $shift['openingCash']]);
        send_json($shift);
    }

    if ($method === 'POST' && $action === 'close') {
        $input = json_input();
        $actor = staff_actor($pdo);
        $input['document'] = closure_validate_document($input);
        $orders = $input['orders'] ?? [];
        $total = array_reduce($orders, fn($sum, $order) => $sum + (int) ($order['total'] ?? 0), 0);
        $pdo->beginTransaction();
        try {
            $lock = $pdo->query("SELECT payload_json FROM app_settings WHERE setting_key = 'shift_state' FOR UPDATE");
            $currentShift = json_decode($lock->fetchColumn() ?: '{}', true);
            if (empty($currentShift['open'])) throw new RuntimeException('El turno ya está cerrado. Actualiza la página.');
            $stmt = $pdo->prepare(
                'INSERT INTO daily_closures (closed_at, business_date, report_json, total, tomorrow_cash, closed_by_user_id)
                 VALUES (NOW(), :business_date, :report_json, :total, :tomorrow_cash, :closed_by_user_id)'
            );
            $stmt->execute([
                ':report_json' => json_encode($input, JSON_UNESCAPED_UNICODE),
                ':business_date' => $input['shiftDate'] ?? ($currentShift['businessDate'] ?? business_day_key()),
                ':total' => $total,
                ':tomorrow_cash' => (int) ($input['tomorrowCash'] ?? 0),
                ':closed_by_user_id' => $actor['id'] ?? null,
            ]);

            $closureId = (int)$pdo->lastInsertId();
            closure_enqueue($pdo, $closureId, $input, $total);

            $orderIds = array_values(array_filter(array_map(fn($order) => $order['id'] ?? '', $orders)));
            if ($orderIds) {
                $placeholders = implode(',', array_fill(0, count($orderIds), '?'));
                $delete = $pdo->prepare("DELETE FROM orders WHERE id IN ($placeholders)");
                $delete->execute($orderIds);
            }
            if (!empty($input['shiftDate'])) {
                $deleteDate = $pdo->prepare("DELETE FROM orders WHERE business_date = ? OR (business_date IS NULL AND DATE(created_at) = ?)");
                $deleteDate->execute([$input['shiftDate'], $input['shiftDate']]);
            }
            setting_set($pdo, 'shift_state', [
                'open' => false,
                'openingCash' => (int) ($input['tomorrowCash'] ?? 0),
                'openedAt' => null,
                'lastClosedAt' => date('c'),
                'businessDate' => null,
                'closedBy' => $actor,
            ]);
            staff_log($pdo, $actor, 'shift.closed', 'daily_closure', (string) $closureId, ['total' => $total]);
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $error;
        }
        send_json(['ok' => true, 'closureId' => $closureId, 'notification' => 'queued']);
    }

    send_json(['error' => 'Metodo no permitido'], 405);
} catch (Throwable $error) {
    fail($error);
}

