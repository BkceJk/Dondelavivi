<?php
require __DIR__ . '/db.php';
require_once __DIR__ . '/business_day.php';

try {
    $pdo = db();
    $method = $_SERVER['REQUEST_METHOD'];
    $date = $_GET['date'] ?? business_day_key();

    if ($method === 'GET') {
        $stmt = $pdo->prepare('SELECT id, description, amount, created_at FROM daily_expenses WHERE expense_date = ? ORDER BY created_at DESC');
        $stmt->execute([$date]);
        send_json(array_map(function ($row) {
            return [
                'id' => (string) $row['id'],
                'description' => $row['description'],
                'amount' => (int) $row['amount'],
                'createdAt' => date('c', strtotime($row['created_at'])),
            ];
        }, $stmt->fetchAll()));
    }

    if ($method === 'POST') {
        $input = json_input();
        $stmt = $pdo->prepare('INSERT INTO daily_expenses (expense_date, description, amount, created_at) VALUES (?, ?, ?, NOW())');
        $stmt->execute([$date, $input['description'] ?? '', (int) ($input['amount'] ?? 0)]);
        send_json([
            'id' => (string) $pdo->lastInsertId(),
            'description' => $input['description'] ?? '',
            'amount' => (int) ($input['amount'] ?? 0),
            'createdAt' => date('c'),
        ], 201);
    }

    if ($method === 'DELETE') {
        $id = $_GET['id'] ?? '';
        $stmt = $pdo->prepare('DELETE FROM daily_expenses WHERE id = ?');
        $stmt->execute([$id]);
        send_json(['ok' => true]);
    }

    send_json(['error' => 'Metodo no permitido'], 405);
} catch (Throwable $error) {
    fail($error);
}
