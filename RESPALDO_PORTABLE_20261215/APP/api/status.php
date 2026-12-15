<?php
require __DIR__ . '/db.php';

try {
    $pdo = db();
    $tables = ['orders', 'app_settings', 'ticket_counters', 'daily_closures', 'daily_expenses', 'meats'];
    foreach ($tables as $table) {
        $pdo->query("SELECT 1 FROM `$table` LIMIT 1");
    }
    send_json(['ok' => true, 'connected' => true, 'tables' => $tables]);
} catch (Throwable $error) {
    fail($error);
}
