-- Donde la Vivi POS
-- Instalacion y migracion segura para XAMPP/MariaDB.
-- Este archivo se puede ejecutar varias veces:
--   * No elimina tablas.
--   * No elimina pedidos ni configuraciones.
--   * Solo crea estructuras faltantes y agrega columnas nuevas.

CREATE DATABASE IF NOT EXISTS donde_la_vivi_pos
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'Caja'@'%' IDENTIFIED BY '0626';
CREATE USER IF NOT EXISTS 'Caja'@'localhost' IDENTIFIED BY '0626';
ALTER USER 'Caja'@'%' IDENTIFIED BY '0626';
ALTER USER 'Caja'@'localhost' IDENTIFIED BY '0626';
GRANT ALL PRIVILEGES ON donde_la_vivi_pos.* TO 'Caja'@'%' WITH GRANT OPTION;
GRANT ALL PRIVILEGES ON donde_la_vivi_pos.* TO 'Caja'@'localhost' WITH GRANT OPTION;
FLUSH PRIVILEGES;

USE donde_la_vivi_pos;

CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(64) PRIMARY KEY,
  ticket VARCHAR(8) NOT NULL UNIQUE,
  customer_name VARCHAR(160) NOT NULL,
  payment_method ENUM('Efectivo', 'Transferencia', 'Debito', 'Otro') NOT NULL,
  source ENUM('Presencial', 'Llamada telefonica', 'Instagram', 'Messenger', 'WhatsApp') NOT NULL DEFAULT 'Presencial',
  callback_phone VARCHAR(80) NULL,
  notes TEXT NULL,
  delivery_json JSON NULL,
  items_json JSON NOT NULL,
  manual_charges_json JSON NULL,
  subtotal INT NOT NULL DEFAULT 0,
  sale_discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  sale_discount INT NOT NULL DEFAULT 0,
  total INT NOT NULL DEFAULT 0,
  status VARCHAR(60) NOT NULL DEFAULT 'Recibido',
  created_at DATETIME NOT NULL,
  business_date DATE NULL,
  status_changed_at DATETIME NOT NULL,
  visible TINYINT(1) NOT NULL DEFAULT 1,
  stock_reserved TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_orders_created_at (created_at),
  INDEX idx_orders_business_date (business_date),
  INDEX idx_orders_visible (visible),
  INDEX idx_orders_status (status)
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS source ENUM('Presencial', 'Llamada telefonica', 'Instagram', 'Messenger', 'WhatsApp') NOT NULL DEFAULT 'Presencial';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS callback_phone VARCHAR(80) NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS notes TEXT NULL AFTER callback_phone;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_json JSON NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS manual_charges_json JSON NULL AFTER items_json;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal INT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sale_discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0 AFTER subtotal;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sale_discount INT NOT NULL DEFAULT 0 AFTER subtotal;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS stock_reserved TINYINT(1) NOT NULL DEFAULT 0 AFTER visible;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS business_date DATE NULL AFTER created_at;
ALTER TABLE orders MODIFY COLUMN status VARCHAR(60) NOT NULL DEFAULT 'Recibido';

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at);
CREATE INDEX IF NOT EXISTS idx_orders_business_date ON orders (business_date);
CREATE INDEX IF NOT EXISTS idx_orders_visible ON orders (visible);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  payload_json JSON NOT NULL,
  updated_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_closures (
  id INT AUTO_INCREMENT PRIMARY KEY,
  closed_at DATETIME NOT NULL,
  report_json JSON NOT NULL,
  total INT NOT NULL DEFAULT 0,
  tomorrow_cash INT NOT NULL DEFAULT 0
);

ALTER TABLE daily_closures ADD COLUMN IF NOT EXISTS business_date DATE NULL AFTER closed_at;
CREATE INDEX IF NOT EXISTS idx_daily_closures_business_date ON daily_closures (business_date);

CREATE TABLE IF NOT EXISTS daily_expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  expense_date DATE NOT NULL,
  description VARCHAR(220) NOT NULL,
  amount INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  INDEX idx_daily_expenses_date (expense_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_expenses_date ON daily_expenses (expense_date);

CREATE TABLE IF NOT EXISTS ticket_counters (
  counter_month CHAR(7) PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_categories (
  id VARCHAR(80) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  description TEXT NULL,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(100) PRIMARY KEY,
  category_id VARCHAR(80) NOT NULL,
  name VARCHAR(180) NOT NULL,
  price INT NOT NULL DEFAULT 0,
  base_ingredients_json JSON NOT NULL,
  config_json JSON NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  FOREIGN KEY (category_id) REFERENCES product_categories(id)
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_active ON products (active);

CREATE TABLE IF NOT EXISTS addons (
  id VARCHAR(100) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  price INT NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS meats (
  id VARCHAR(100) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0
);

-- Inventario opcional por ingrediente. controlled=0 significa stock ilimitado.
CREATE TABLE IF NOT EXISTS ingredient_stock (
  ingredient_id VARCHAR(160) PRIMARY KEY,
  controlled TINYINT(1) NOT NULL DEFAULT 0,
  quantity INT NOT NULL DEFAULT 0,
  low_threshold INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by VARCHAR(64) NOT NULL DEFAULT 'setup'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ingredient_stock_audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ingredient_id VARCHAR(160) NOT NULL,
  change_amount INT NOT NULL,
  quantity_after INT NOT NULL,
  reason VARCHAR(80) NOT NULL,
  actor VARCHAR(64) NOT NULL,
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_stock_audit_ingredient (ingredient_id),
  INDEX idx_stock_audit_changed (changed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO meats (id, name, active, sort_order) VALUES
  ('mechada', 'Mechada', 1, 0),
  ('ave', 'Ave', 1, 1),
  ('churrasco', 'Churrasco', 1, 2);

CREATE TABLE IF NOT EXISTS promotion_components (
  id INT AUTO_INCREMENT PRIMARY KEY,
  promotion_id VARCHAR(100) NOT NULL,
  component_product_id VARCHAR(100) NULL,
  component_name VARCHAR(180) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  config_json JSON NULL,
  FOREIGN KEY (promotion_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_promotion_components_promotion ON promotion_components (promotion_id);
CREATE INDEX IF NOT EXISTS idx_promotion_components_product ON promotion_components (component_product_id);

-- Usuarios de caja y trazabilidad de responsables.
CREATE TABLE IF NOT EXISTS staff_users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  display_name VARCHAR(80) NOT NULL,
  username VARCHAR(32) NOT NULL UNIQUE,
  pin_hash VARCHAR(255) NOT NULL,
  role ENUM('cashier','manager') NOT NULL DEFAULT 'cashier',
  status ENUM('pending','approved','rejected','disabled') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL,
  approved_at DATETIME NULL,
  INDEX idx_staff_users_status (status)
);
CREATE TABLE IF NOT EXISTS staff_sessions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL,
  last_seen_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES staff_users(id) ON DELETE CASCADE,
  INDEX idx_staff_sessions_expiry (expires_at)
);
CREATE TABLE IF NOT EXISTS staff_approval_outbox (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  status ENUM('pending','sent','resolved') NOT NULL DEFAULT 'pending',
  decision ENUM('approve','reject') NULL,
  created_at DATETIME NOT NULL,
  sent_at DATETIME NULL,
  resolved_at DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES staff_users(id) ON DELETE CASCADE,
  INDEX idx_staff_approval_status (status)
);
CREATE TABLE IF NOT EXISTS staff_activity_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  details_json JSON NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES staff_users(id),
  INDEX idx_staff_activity_entity (entity_type,entity_id),
  INDEX idx_staff_activity_created (created_at)
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS created_by_user_id INT NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_by_user_id INT NULL;
ALTER TABLE daily_closures ADD COLUMN IF NOT EXISTS closed_by_user_id INT NULL;
