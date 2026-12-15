<?php
require __DIR__ . '/db.php';

try {
    $pdo = db();
    $queries = [
        "CREATE TABLE IF NOT EXISTS staff_users (id INT AUTO_INCREMENT PRIMARY KEY, display_name VARCHAR(80) NOT NULL, username VARCHAR(32) NOT NULL UNIQUE, pin_hash VARCHAR(255) NOT NULL, role ENUM('cashier','manager') NOT NULL DEFAULT 'cashier', status ENUM('pending','approved','rejected','disabled') NOT NULL DEFAULT 'pending', created_at DATETIME NOT NULL, approved_at DATETIME NULL, INDEX idx_staff_users_status (status))",
        "CREATE TABLE IF NOT EXISTS staff_sessions (id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, token_hash CHAR(64) NOT NULL UNIQUE, expires_at DATETIME NOT NULL, created_at DATETIME NOT NULL, last_seen_at DATETIME NOT NULL, FOREIGN KEY (user_id) REFERENCES staff_users(id) ON DELETE CASCADE, INDEX idx_staff_sessions_expiry (expires_at))",
        "CREATE TABLE IF NOT EXISTS staff_approval_outbox (id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, status ENUM('pending','sent','resolved') NOT NULL DEFAULT 'pending', decision ENUM('approve','reject') NULL, created_at DATETIME NOT NULL, sent_at DATETIME NULL, resolved_at DATETIME NULL, FOREIGN KEY (user_id) REFERENCES staff_users(id) ON DELETE CASCADE, INDEX idx_staff_approval_status (status))",
        "CREATE TABLE IF NOT EXISTS staff_activity_log (id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, action VARCHAR(80) NOT NULL, entity_type VARCHAR(80) NOT NULL, entity_id VARCHAR(100) NOT NULL, details_json JSON NULL, created_at DATETIME NOT NULL, FOREIGN KEY (user_id) REFERENCES staff_users(id), INDEX idx_staff_activity_entity (entity_type,entity_id), INDEX idx_staff_activity_created (created_at))",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS created_by_user_id INT NULL",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_by_user_id INT NULL",
        "ALTER TABLE daily_closures ADD COLUMN IF NOT EXISTS closed_by_user_id INT NULL",
    ];
    foreach ($queries as $query) $pdo->exec($query);
    echo "Migración de usuarios aplicada.\n";
} catch (Throwable $error) { fwrite(STDERR, $error->getMessage()."\n"); exit(1); }
