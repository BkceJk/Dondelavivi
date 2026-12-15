<?php
require __DIR__ . '/db.php';
require_once __DIR__ . '/order_notifications.php';
require_once __DIR__ . '/availability_lib.php';
require_once __DIR__ . '/staff_access.php';
require_once __DIR__ . '/business_day.php';

function normalize_manual_charges($charges): array
{
    if (!is_array($charges)) {
        return [];
    }

    $normalized = [];
    foreach ($charges as $charge) {
        $name = trim((string) ($charge['name'] ?? ''));
        $amount = max(0, (int) round((float) ($charge['amount'] ?? 0)));
        if ($name === '' || $amount <= 0) {
            continue;
        }
        $normalized[] = [
            'id' => (string) ($charge['id'] ?? uniqid('manual-', true)),
            'name' => $name,
            'amount' => $amount,
        ];
    }
    return $normalized;
}

function order_delivery_meta(array $order): array
{
    $delivery = is_array($order['delivery'] ?? null) ? $order['delivery'] : [];
    $delivery['enabled'] = !empty($delivery['enabled']);
    $delivery['address'] = trim((string) ($delivery['address'] ?? ''));
    $delivery['fee'] = $delivery['enabled'] ? max(0, (int) ($delivery['fee'] ?? 0)) : 0;
    $delivery['fulfillmentType'] = in_array(($order['fulfillmentType'] ?? $delivery['fulfillmentType'] ?? ''), ['Para servir', 'Para llevar'], true)
        ? ($order['fulfillmentType'] ?? $delivery['fulfillmentType'])
        : '';
    $scheduledTime = trim((string) ($order['scheduledTime'] ?? $delivery['scheduledTime'] ?? ''));
    $delivery['scheduledTime'] = preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $scheduledTime) ? $scheduledTime : '';
    return $delivery;
}

function order_totals(array $order): array
{
    $items = $order['items'] ?? [];
    $calculatedSubtotal = array_reduce($items, function ($sum, $item) {
        return $sum + (int) ($item['total'] ?? 0);
    }, 0);
    $manualCharges = normalize_manual_charges($order['manualCharges'] ?? []);
    $calculatedSubtotal += array_reduce($manualCharges, function ($sum, $charge) {
        return $sum + (int) $charge['amount'];
    }, 0);
    $subtotal = max(0, $calculatedSubtotal);
    if (array_key_exists('saleDiscountPercent', $order)) {
        $discountPercent = min(100, max(0, (float) $order['saleDiscountPercent']));
    } else {
        $legacyDiscount = min($subtotal, max(0, (int) ($order['saleDiscount'] ?? 0)));
        $discountPercent = $subtotal > 0 ? ($legacyDiscount * 100 / $subtotal) : 0;
    }
    $discount = min($subtotal, max(0, (int) round($subtotal * $discountPercent / 100)));
    $delivery = $order['delivery'] ?? [];
    $deliveryFee = !empty($delivery['enabled']) ? max(0, (int) ($delivery['fee'] ?? 0)) : 0;
    $rawTotal = max(0, $subtotal - $discount + $deliveryFee);

    return [
        'subtotal' => $subtotal,
        'saleDiscountPercent' => $discountPercent,
        'saleDiscount' => $discount,
        'total' => (int) (round($rawTotal / 10) * 10),
        'manualCharges' => $manualCharges,
    ];
}

function database_order(array $row): array
{
    $delivery = json_decode($row['delivery_json'] ?? 'null', true) ?: ['enabled' => false, 'address' => '', 'fee' => 0];
    return [
        'id' => $row['id'],
        'ticket' => $row['ticket'],
        'customerName' => $row['customer_name'],
        'paymentMethod' => $row['payment_method'],
        'source' => $row['source'] ?? 'Presencial',
        'callbackPhone' => $row['callback_phone'] ?? '',
        'notes' => $row['notes'] ?? '',
        'delivery' => $delivery,
        'fulfillmentType' => $delivery['fulfillmentType'] ?? '',
        'scheduledTime' => $delivery['scheduledTime'] ?? '',
        'items' => json_decode($row['items_json'], true) ?: [],
        'manualCharges' => json_decode($row['manual_charges_json'] ?? '[]', true) ?: [],
        'subtotal' => (int) ($row['subtotal'] ?? $row['total']),
        'saleDiscountPercent' => (float) ($row['sale_discount_percent'] ?? 0),
        'saleDiscount' => (int) ($row['sale_discount'] ?? 0),
        'total' => (int) $row['total'],
        'status' => $row['status'],
        'createdAt' => date('c', strtotime($row['created_at'])),
        'businessDate' => $row['business_date'] ?? business_day_key($row['created_at'] ?? null),
        'statusChangedAt' => date('c', strtotime($row['status_changed_at'])),
        'visible' => (bool) $row['visible'],
        'createdBy' => !empty($row['created_by_user_id']) ? [
            'id' => (int) $row['created_by_user_id'],
            'displayName' => $row['created_by_name'] ?? '',
            'username' => $row['created_by_username'] ?? '',
        ] : null,
        'updatedBy' => !empty($row['updated_by_user_id']) ? [
            'id' => (int) $row['updated_by_user_id'],
            'displayName' => $row['updated_by_name'] ?? '',
            'username' => $row['updated_by_username'] ?? '',
        ] : null,
    ];
}

function require_order_fields(array $order): void
{
    foreach (['id', 'ticket', 'customerName', 'paymentMethod', 'items', 'status', 'createdAt', 'statusChangedAt'] as $field) {
        if (!array_key_exists($field, $order)) {
            throw new InvalidArgumentException("Falta el campo obligatorio: $field");
        }
    }
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    $pdo = db();
    av_setup($pdo);

    if ($method === 'GET') {
        $stmt = $pdo->query('SELECT o.*, created_by.display_name AS created_by_name, created_by.username AS created_by_username, updated_by.display_name AS updated_by_name, updated_by.username AS updated_by_username FROM orders o LEFT JOIN staff_users created_by ON created_by.id = o.created_by_user_id LEFT JOIN staff_users updated_by ON updated_by.id = o.updated_by_user_id ORDER BY o.created_at DESC');
        $orders = array_map('database_order', $stmt->fetchAll());
        send_json($orders);
    }

    if ($method === 'POST') {
        $order = json_input();
        require_order_fields($order);
        $totals = order_totals($order);
        $order = array_merge($order, $totals);
        $order['delivery'] = order_delivery_meta($order);
        $order['fulfillmentType'] = $order['delivery']['fulfillmentType'];
        $order['scheduledTime'] = $order['delivery']['scheduledTime'];
        $actor = staff_actor($pdo);
        if ($actor) {
            $order['createdBy'] = $actor;
            $order['updatedBy'] = $actor;
        }
        $pdo->beginTransaction();
        av_guard($pdo, $order['items']);
        $stmt = $pdo->prepare(
            'INSERT INTO orders (id, ticket, customer_name, payment_method, source, callback_phone, notes, delivery_json, items_json, manual_charges_json, subtotal, sale_discount_percent, sale_discount, total, status, created_at, business_date, status_changed_at, visible, stock_reserved, created_by_user_id, updated_by_user_id)
             VALUES (:id, :ticket, :customer_name, :payment_method, :source, :callback_phone, :notes, :delivery_json, :items_json, :manual_charges_json, :subtotal, :sale_discount_percent, :sale_discount, :total, :status, :created_at, :business_date, :status_changed_at, :visible, 1, :created_by_user_id, :updated_by_user_id)'
        );
        $stmt->execute([
            ':id' => $order['id'],
            ':ticket' => $order['ticket'],
            ':customer_name' => $order['customerName'],
            ':payment_method' => $order['paymentMethod'],
            ':source' => $order['source'] ?? 'Presencial',
            ':callback_phone' => $order['callbackPhone'] ?? '',
            ':notes' => trim((string) ($order['notes'] ?? '')),
            ':delivery_json' => json_encode($order['delivery'] ?? ['enabled' => false], JSON_UNESCAPED_UNICODE),
            ':items_json' => json_encode($order['items'], JSON_UNESCAPED_UNICODE),
            ':manual_charges_json' => json_encode($totals['manualCharges'], JSON_UNESCAPED_UNICODE),
            ':subtotal' => $totals['subtotal'],
            ':sale_discount_percent' => $totals['saleDiscountPercent'],
            ':sale_discount' => $totals['saleDiscount'],
            ':total' => $totals['total'],
            ':status' => $order['status'],
            ':created_at' => date('Y-m-d H:i:s', strtotime($order['createdAt'])),
            ':business_date' => business_day_key($order['createdAt']),
            ':status_changed_at' => date('Y-m-d H:i:s', strtotime($order['statusChangedAt'])),
            ':visible' => !empty($order['visible']) ? 1 : 0,
            ':created_by_user_id' => $actor['id'] ?? null,
            ':updated_by_user_id' => $actor['id'] ?? null,
        ]);
        staff_log($pdo, $actor, 'order.created', 'order', (string) $order['id'], ['ticket' => $order['ticket']]);
        $pdo->commit();
        send_json($order, 201);
    }

    if ($method === 'PATCH') {
        $id = $_GET['id'] ?? '';
        if ($id === '') {
            send_json(['error' => 'Falta id del pedido'], 400);
        }
        $input = json_input();
        $actor = staff_actor($pdo);
        $pdo->beginTransaction();
        $find = $pdo->prepare('SELECT * FROM orders WHERE id = ? FOR UPDATE');
        $find->execute([$id]);
        $existing = $find->fetch();
        if (!$existing) {
            send_json(['error' => 'Pedido no encontrado'], 404);
        }
        $beforeOrder = database_order($existing);
        if (($input['notificationAction'] ?? '') === 'document.edit') {
            unset($input['status'], $input['statusChangedAt'], $input['visible']);
        }
        $order = array_replace($beforeOrder, $input);
        $totals = order_totals($order);
        $order = array_merge($order, $totals);
        $order['delivery'] = order_delivery_meta($order);
        $order['fulfillmentType'] = $order['delivery']['fulfillmentType'];
        $order['scheduledTime'] = $order['delivery']['scheduledTime'];
        $itemsChanged = ($order['items'] ?? []) != (json_decode($existing['items_json'], true) ?: []);
        if ($itemsChanged) av_replace($pdo, database_order($existing)['items'], $order['items'], !empty($existing['stock_reserved']), 'edicion');
        $stmt = $pdo->prepare(
            'UPDATE orders
             SET customer_name = :customer_name, payment_method = :payment_method, source = :source, callback_phone = :callback_phone, notes = :notes,
                 delivery_json = :delivery_json, items_json = :items_json, manual_charges_json = :manual_charges_json, subtotal = :subtotal,
                 sale_discount_percent = :sale_discount_percent, sale_discount = :sale_discount, total = :total,
                 status = :status, status_changed_at = :status_changed_at, visible = :visible,
                 stock_reserved = CASE WHEN :stock_items_changed = 1 THEN 1 ELSE stock_reserved END,
                 updated_by_user_id = COALESCE(:updated_by_user_id, updated_by_user_id)
             WHERE id = :id'
        );
        $stmt->execute([
            ':id' => $id,
            ':customer_name' => $order['customerName'],
            ':payment_method' => $order['paymentMethod'],
            ':source' => $order['source'] ?? 'Presencial',
            ':callback_phone' => $order['callbackPhone'] ?? '',
            ':notes' => trim((string) ($order['notes'] ?? '')),
            ':delivery_json' => json_encode($order['delivery'] ?? ['enabled' => false], JSON_UNESCAPED_UNICODE),
            ':items_json' => json_encode($order['items'], JSON_UNESCAPED_UNICODE),
            ':manual_charges_json' => json_encode($totals['manualCharges'], JSON_UNESCAPED_UNICODE),
            ':subtotal' => $totals['subtotal'],
            ':sale_discount_percent' => $totals['saleDiscountPercent'],
            ':sale_discount' => $totals['saleDiscount'],
            ':total' => $totals['total'],
            ':status' => $order['status'],
            ':status_changed_at' => date('Y-m-d H:i:s', strtotime($order['statusChangedAt'])),
            ':visible' => !empty($order['visible']) ? 1 : 0,
            ':stock_items_changed' => $itemsChanged ? 1 : 0,
            ':updated_by_user_id' => $actor['id'] ?? null,
        ]);
        $find->execute([$id]);
        $order = database_order($find->fetch());
        if ($actor) $order['updatedBy'] = $actor;
        notification_patch($pdo, $beforeOrder, $order);
        staff_log($pdo, $actor, 'order.updated', 'order', (string) $id, ['ticket' => $order['ticket']]);
        $pdo->commit();
        send_json($order);
    }

    if ($method === 'DELETE') {
        $id = $_GET['id'] ?? '';
        $pdo->beginTransaction();
        $find=$pdo->prepare('SELECT items_json,stock_reserved FROM orders WHERE id=? FOR UPDATE'); $find->execute([$id]); $old=$find->fetch();
        if ($old && !empty($old['stock_reserved'])) av_release($pdo,json_decode($old['items_json'],true)?:[],'eliminacion');
        $stmt = $pdo->prepare('DELETE FROM orders WHERE id = ?'); $stmt->execute([$id]);
        $pdo->commit();
        send_json(['ok' => true]);
    }

    send_json(['error' => 'Metodo no permitido'], 405);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ($error instanceof DomainException) send_json(['error' => $error->getMessage()], 409);
    fail($error);
}
