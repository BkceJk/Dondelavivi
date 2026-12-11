<?php
require __DIR__ . '/db.php';

function ticket_parts(): array
{
    return [
        'storage' => date('Y-m'),
        'prefix' => date('my'),
    ];
}

try {
    $pdo = db();
    $method = $_SERVER['REQUEST_METHOD'];
    $parts = ticket_parts();

    if ($method === 'GET') {
        if (($_GET['action'] ?? '') === 'total') {
            $from = $_GET['from'] ?? '2026-07-03';
            $fromMonth = date('Y-m', strtotime($from));
            $stmt = $pdo->prepare('SELECT COALESCE(SUM(last_number), 0) FROM ticket_counters WHERE counter_month >= ?');
            $stmt->execute([$fromMonth]);
            send_json(['total' => (int) $stmt->fetchColumn(), 'from' => $from]);
        }
        $stmt = $pdo->prepare('SELECT last_number FROM ticket_counters WHERE counter_month = ?');
        $stmt->execute([$parts['storage']]);
        $last = (int) ($stmt->fetchColumn() ?: 0);
        send_json(['ticket' => $parts['prefix'] . str_pad((string) ($last + 1), 4, '0', STR_PAD_LEFT)]);
    }

    if ($method === 'POST') {
        $pdo->beginTransaction();
        $stmt = $pdo->prepare('SELECT last_number FROM ticket_counters WHERE counter_month = ? FOR UPDATE');
        $stmt->execute([$parts['storage']]);
        $last = $stmt->fetchColumn();
        $next = ((int) ($last ?: 0)) + 1;
        if ($last === false) {
            $insert = $pdo->prepare('INSERT INTO ticket_counters (counter_month, last_number) VALUES (?, ?)');
            $insert->execute([$parts['storage'], $next]);
        } else {
            $update = $pdo->prepare('UPDATE ticket_counters SET last_number = ? WHERE counter_month = ?');
            $update->execute([$next, $parts['storage']]);
        }
        $pdo->commit();
        send_json(['ticket' => $parts['prefix'] . str_pad((string) $next, 4, '0', STR_PAD_LEFT)]);
    }

    send_json(['error' => 'Metodo no permitido'], 405);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fail($error);
}
