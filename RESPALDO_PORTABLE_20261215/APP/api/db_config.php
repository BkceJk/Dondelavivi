<?php
require __DIR__ . '/db.php';

function clean_config(array $input): array
{
    return [
        'host' => trim((string) ($input['host'] ?? '127.0.0.1')),
        'database' => trim((string) ($input['database'] ?? 'donde_la_vivi_pos')),
        'user' => trim((string) ($input['user'] ?? 'root')),
        'password' => (string) ($input['password'] ?? ''),
        'charset' => trim((string) ($input['charset'] ?? 'utf8mb4')) ?: 'utf8mb4',
    ];
}

function write_config(array $config): void
{
    $contents = "<?php\nreturn " . var_export($config, true) . ";\n";
    file_put_contents(__DIR__ . '/config.local.php', $contents, LOCK_EX);
}

function test_config(array $config): bool
{
    $dsn = sprintf(
        'mysql:host=%s;dbname=%s;charset=%s',
        $config['host'],
        $config['database'],
        $config['charset']
    );

    $pdo = new PDO($dsn, $config['user'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    return (bool) $pdo->query('SELECT 1')->fetchColumn();
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    $action = $_GET['action'] ?? '';

    if ($method === 'GET') {
        $path = file_exists(__DIR__ . '/config.local.php')
            ? __DIR__ . '/config.local.php'
            : __DIR__ . '/config.php';
        $config = require $path;
        unset($config['password']);
        send_json($config);
    }

    if ($method === 'POST') {
        $config = clean_config(json_input());

        if ($action === 'test') {
            send_json(['ok' => test_config($config)]);
        }

        write_config($config);
        send_json(['ok' => true]);
    }

    send_json(['error' => 'Metodo no permitido'], 405);
} catch (Throwable $error) {
    fail($error);
}
