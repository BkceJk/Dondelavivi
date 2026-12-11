<?php
require __DIR__ . '/db.php';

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
        ]));
    }

    if ($method === 'POST' && $action === 'open') {
        $input = json_input();
        $shift = [
            'open' => true,
            'openingCash' => (int) ($input['openingCash'] ?? 0),
            'openedAt' => date('c'),
            'lastClosedAt' => $input['lastClosedAt'] ?? null,
        ];
        setting_set($pdo, 'shift_state', $shift);
        send_json($shift);
    }

    if ($method === 'POST' && $action === 'close') {
        $input = json_input();
        $orders = $input['orders'] ?? [];
        $total = array_reduce($orders, fn($sum, $order) => $sum + (int) ($order['total'] ?? 0), 0);
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'INSERT INTO daily_closures (closed_at, report_json, total, tomorrow_cash)
                 VALUES (NOW(), :report_json, :total, :tomorrow_cash)'
            );
            $stmt->execute([
                ':report_json' => json_encode($input, JSON_UNESCAPED_UNICODE),
                ':total' => $total,
                ':tomorrow_cash' => (int) ($input['tomorrowCash'] ?? 0),
            ]);

            $orderIds = array_values(array_filter(array_map(fn($order) => $order['id'] ?? '', $orders)));
            if ($orderIds) {
                $placeholders = implode(',', array_fill(0, count($orderIds), '?'));
                $delete = $pdo->prepare("DELETE FROM orders WHERE id IN ($placeholders)");
                $delete->execute($orderIds);
            }
            if (!empty($input['shiftDate'])) {
                $deleteDate = $pdo->prepare("DELETE FROM orders WHERE DATE(created_at) = ?");
                $deleteDate->execute([$input['shiftDate']]);
            }
            setting_set($pdo, 'shift_state', [
                'open' => false,
                'openingCash' => (int) ($input['tomorrowCash'] ?? 0),
                'openedAt' => null,
                'lastClosedAt' => date('c'),
            ]);
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $error;
        }
        send_json(['ok' => true]);
    }

    send_json(['error' => 'Metodo no permitido'], 405);
} catch (Throwable $error) {
    fail($error);
}

