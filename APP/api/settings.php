<?php
require __DIR__ . '/db.php';

try {
    $pdo = db();
    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'GET') {
        $stmt = $pdo->prepare('SELECT payload_json FROM app_settings WHERE setting_key = ?');
        $stmt->execute(['catalog']);
        $payload = $stmt->fetchColumn();
        if (!$payload) {
            $seedPath = __DIR__ . '/../assets/products.json';
            if (!file_exists($seedPath)) {
                send_json(['error' => 'No existe catalogo inicial en assets/products.json'], 500);
            }
            $payload = file_get_contents($seedPath);
            $seed = json_decode($payload, true);
            if (!is_array($seed)) {
                send_json(['error' => 'Catalogo inicial invalido'], 500);
            }
            save_catalog($pdo, $seed);
            send_json($seed);
        }
        $data = json_decode($payload, true);
        try {
            $meats = $pdo->query('SELECT id, name FROM meats WHERE active = 1 ORDER BY sort_order, name')->fetchAll();
            if ($meats) {
                $data['meats'] = array_map(fn($row) => ['id' => $row['id'], 'name' => $row['name']], $meats);
            }
        } catch (Throwable $ignored) {
            // Compatible con bases anteriores a la tabla meats.
        }
        send_json($data);
    }

    if ($method === 'POST') {
        $payload = json_input();
        save_catalog($pdo, $payload);
        send_json(['ok' => true]);
    }

    send_json(['error' => 'Metodo no permitido'], 405);
} catch (Throwable $error) {
    fail($error);
}

function save_catalog(PDO $pdo, array $payload): void
{
    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE FROM app_settings WHERE setting_key = ?')->execute(['catalog']);
        $stmt = $pdo->prepare('INSERT INTO app_settings (setting_key, payload_json, updated_at) VALUES ("catalog", :payload, NOW())');
        $stmt->execute([':payload' => json_encode($payload, JSON_UNESCAPED_UNICODE)]);

        try {
            $pdo->exec('DELETE FROM promotion_components');
            $pdo->exec('DELETE FROM products');
            $pdo->exec('DELETE FROM product_categories');
            $pdo->exec('DELETE FROM addons');
            $pdo->exec('DELETE FROM meats');

            $catStmt = $pdo->prepare('INSERT INTO product_categories (id, name, description, sort_order) VALUES (?, ?, ?, ?)');
            $productStmt = $pdo->prepare('INSERT INTO products (id, category_id, name, price, base_ingredients_json, config_json, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1, ?)');
            $componentStmt = $pdo->prepare('INSERT INTO promotion_components (promotion_id, component_product_id, component_name, quantity, config_json) VALUES (?, ?, ?, ?, ?)');
            foreach (($payload['categories'] ?? []) as $catIndex => $cat) {
                $catStmt->execute([$cat['id'], $cat['name'], $cat['description'] ?? '', $catIndex]);
                foreach (($cat['items'] ?? []) as $itemIndex => $item) {
                    $config = $item;
                    unset($config['id'], $config['name'], $config['price'], $config['baseIngredients']);
                    $productStmt->execute([
                        $item['id'],
                        $cat['id'],
                        $item['name'],
                        (int) ($item['price'] ?? 0),
                        json_encode($item['baseIngredients'] ?? [], JSON_UNESCAPED_UNICODE),
                        json_encode($config, JSON_UNESCAPED_UNICODE),
                        $itemIndex
                    ]);
                    foreach (($item['components'] ?? []) as $component) {
                        $componentStmt->execute([
                            $item['id'],
                            $component['productId'] ?? null,
                            $component['name'] ?? 'Producto',
                            (int) ($component['quantity'] ?? 1),
                            json_encode($component, JSON_UNESCAPED_UNICODE)
                        ]);
                    }
                }
            }
            $addonStmt = $pdo->prepare('INSERT INTO addons (id, name, price, active) VALUES (?, ?, ?, 1)');
            foreach (($payload['addOns'] ?? []) as $addon) {
                $addonStmt->execute([$addon['id'], $addon['name'], (int) ($addon['price'] ?? 0)]);
            }
            $meatStmt = $pdo->prepare('INSERT INTO meats (id, name, active, sort_order) VALUES (?, ?, 1, ?)');
            foreach (($payload['meats'] ?? []) as $meatIndex => $meat) {
                $meatStmt->execute([$meat['id'], $meat['name'], $meatIndex]);
            }
        } catch (Throwable $ignored) {
            // Older databases may not have the normalized catalog tables yet; app_settings remains authoritative.
        }

        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}
