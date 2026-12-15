<?php
date_default_timezone_set('America/Santiago');

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, X-Staff-Session');
header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $configPath = file_exists(__DIR__ . '/config.local.php')
        ? __DIR__ . '/config.local.php'
        : __DIR__ . '/config.php';
    $config = require $configPath;
    $dsn = sprintf(
        'mysql:host=%s;dbname=%s;charset=%s',
        $config['host'],
        $config['database'],
        $config['charset'] ?? 'utf8mb4'
    );

    $pdo = new PDO($dsn, $config['user'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('SET time_zone = ' . $pdo->quote(date('P')));

    return $pdo;
}

function json_input(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        throw new InvalidArgumentException('JSON invalido: ' . json_last_error_msg());
    }
    return $data;
}

function send_json($payload, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function fail(Throwable $error): void
{
    send_json(['error' => $error->getMessage()], 500);
}

function setting_get(PDO $pdo, string $key, $fallback = null)
{
    $stmt = $pdo->prepare('SELECT payload_json FROM app_settings WHERE setting_key = ?');
    $stmt->execute([$key]);
    $payload = $stmt->fetchColumn();
    return $payload ? json_decode($payload, true) : $fallback;
}

function setting_set(PDO $pdo, string $key, $payload): void
{
    $stmt = $pdo->prepare(
        'INSERT INTO app_settings (setting_key, payload_json, updated_at)
         VALUES (:setting_key, :payload_json, NOW())
         ON DUPLICATE KEY UPDATE payload_json = VALUES(payload_json), updated_at = NOW()'
    );
    $stmt->execute([
        ':setting_key' => $key,
        ':payload_json' => json_encode($payload, JSON_UNESCAPED_UNICODE),
    ]);
}
