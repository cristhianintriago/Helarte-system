-- ==========================================
-- ESTRUCTURA RELACIONAL DE LA BASE DE DATOS
-- SISTEMA POS: HELARTE (HELADERÍA)
-- ==========================================

-- Habilitar integridad de llaves foráneas en SQLite
PRAGMA foreign_keys = ON;

-- 1. TABLA DE ROLES
CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT
);

-- 2. TABLA DE PERMISOS
CREATE TABLE IF NOT EXISTS permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT
);

-- 3. RELACIÓN MUCHOS A MUCHOS: ROLES Y PERMISOS
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INTEGER,
    permission_id INTEGER,
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

-- 4. TABLA DE USUARIOS
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role_id INTEGER NOT NULL,
    full_name TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (role_id) REFERENCES roles(id)
);

-- 5. TABLA DE SABORES DE HELADO (INVENTARIO DE SABORES)
CREATE TABLE IF NOT EXISTS flavors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    stock_liters REAL DEFAULT 10.0, -- Control de inventario en litros
    status TEXT DEFAULT 'active' CHECK(status IN ('active', 'inactive'))
);

-- 6. TABLA DE PRODUCTOS
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    price REAL NOT NULL,
    required_flavors INTEGER DEFAULT 0, -- Cantidad de sabores que debe elegir el cajero
    category TEXT DEFAULT 'Helados',   -- 'Helados', 'Bebidas', 'Cafetería'
    icon_type TEXT DEFAULT 'helado'     -- 'helado', 'bebida', 'desayuno'
);

-- 7. TABLA DE REGISTROS DE CAJA (TURNOS)
CREATE TABLE IF NOT EXISTS cash_registers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    closed_at DATETIME,
    opened_by INTEGER NOT NULL,
    closed_by INTEGER,
    initial_cash REAL NOT NULL DEFAULT 0.0,
    expected_cash REAL NOT NULL DEFAULT 0.0,
    actual_cash REAL,
    difference REAL,
    status TEXT DEFAULT 'open' CHECK(status IN ('open', 'closed')),
    FOREIGN KEY (opened_by) REFERENCES users(id),
    FOREIGN KEY (closed_by) REFERENCES users(id)
);

-- 8. TABLA DE VENTAS (PEDIDOS)
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cash_register_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    total REAL NOT NULL,
    payment_method TEXT NOT NULL CHECK(payment_method IN ('Efectivo', 'Transferencia')),
    status TEXT DEFAULT 'completed' CHECK(status IN ('completed', 'cancelled')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (cash_register_id) REFERENCES cash_registers(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
);

-- 9. DETALLE DE LOS ARTÍCULOS EN VENTA (LINEAS DE PEDIDO)
CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    unit_price REAL NOT NULL CHECK(unit_price >= 0),
    subtotal REAL NOT NULL CHECK(subtotal >= 0),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 10. SABORES SELECCIONADOS POR ARTÍCULO DE PEDIDO
CREATE TABLE IF NOT EXISTS order_item_flavors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_item_id INTEGER NOT NULL,
    flavor_id INTEGER NOT NULL,
    FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE,
    FOREIGN KEY (flavor_id) REFERENCES flavors(id) ON DELETE CASCADE
);

-- 11. TABLA DE GASTOS OPERATIVOS
CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cash_register_id INTEGER NOT NULL,
    concept TEXT NOT NULL,
    amount REAL NOT NULL CHECK(amount > 0),
    date TEXT NOT NULL, -- Formato 'YYYY-MM-DD'
    created_by INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (cash_register_id) REFERENCES cash_registers(id),
    FOREIGN KEY (created_by) REFERENCES users(id)
);

-- ==========================================
-- ÍNDICES PARA OPTIMIZACIÓN
-- ==========================================
CREATE INDEX IF NOT EXISTS idx_orders_register ON orders(cash_register_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_item_flavors_item ON order_item_flavors(order_item_id);
CREATE INDEX IF NOT EXISTS idx_expenses_register ON expenses(cash_register_id);

-- ==========================================
-- DATOS SEMILLA (INSERCIONES INICIALES)
-- ==========================================

-- Insertar Roles
INSERT INTO roles (id, name, description) VALUES 
(1, 'root', 'Acceso total y administración del sistema'),
(2, 'Administrador', 'Gestión de catálogo, usuarios y reportes financieros'),
(3, 'Cajero', 'Registro de ventas y control de caja'),
(4, 'Empleado', 'Registro de ventas y visualización de catálogo');

-- Insertar Permisos
INSERT INTO permissions (id, name, description) VALUES
(1, 'manage_users', 'Creación y modificación de usuarios y roles'),
(2, 'manage_catalog', 'Modificación de productos y sabores en inventario'),
(3, 'make_sales', 'Registrar pedidos y cobrar ventas'),
(4, 'manage_finance', 'Registrar gastos y realizar cierres de caja');

-- Asignar Permisos a Roles
-- Rol root: todos los permisos
INSERT INTO role_permissions (role_id, permission_id) VALUES (1, 1), (1, 2), (1, 3), (1, 4);
-- Rol Administrador: catálogo, ventas y finanzas
INSERT INTO role_permissions (role_id, permission_id) VALUES (2, 2), (2, 3), (2, 4);
-- Rol Cajero: ventas y gastos del turno
INSERT INTO role_permissions (role_id, permission_id) VALUES (3, 3), (3, 4);
-- Rol Empleado: solo ventas
INSERT INTO role_permissions (role_id, permission_id) VALUES (4, 3);

-- Insertar Usuario Maestro por Defecto: root (Contraseña original: root123)
-- Hash bcrypt generado para 'root123': $2a$10$wE0v2G1.q92Wlhf5f5P6hOJq8y9Jq6Jsz7.x1tT2C4rE1tUuUuq5C
-- Se almacenará el hash en db.js. Aquí se indica para la estructura de referencia.
INSERT INTO users (id, username, password_hash, role_id, full_name) VALUES 
(1, 'root', '$2a$10$wE0v2G1.q92Wlhf5f5P6hOJq8y9Jq6Jsz7.x1tT2C4rE1tUuUuq5C', 1, 'Usuario Root Maestro');

-- Insertar Sabores de Ejemplo
INSERT INTO flavors (name, stock_liters, status) VALUES
('Frutilla a la Crema', 12.5, 'active'),
('Chocolate Suizo', 15.0, 'active'),
('Dulce de Leche Granizado', 18.0, 'active'),
('Vainilla Split', 10.0, 'active'),
('Limón al Agua', 8.5, 'active'),
('Menta Granizada', 9.0, 'active'),
('Maracuyá', 7.0, 'active'),
('Pistacho Cremoso', 6.5, 'active');

-- Insertar Productos de Ejemplo
INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES
('Copa Helarte (2 Sabores)', 450.00, 2, 'Helados', 'helado'),
('Barquillo Simple (1 Sabor)', 250.00, 1, 'Helados', 'helado'),
('Tarrina Familiar (3 Sabores)', 850.00, 3, 'Helados', 'helado'),
('Helado Infantil (1 Sabor)', 180.00, 1, 'Helados', 'helado'),
('Paleta de Agua Frutal', 120.00, 0, 'Helados', 'helado'),
('Agua Mineral 500ml', 100.00, 0, 'Bebidas', 'bebida'),
('Gaseosa Cola 354ml', 120.00, 0, 'Bebidas', 'bebida'),
('Licuado de Frutilla con Leche', 320.00, 0, 'Bebidas', 'bebida'),
('Waffle Helarte con Frutas', 480.00, 0, 'Cafetería', 'desayuno'),
('Café con 2 Medialunas', 250.00, 0, 'Cafetería', 'desayuno'),
('Tostado Jamón y Queso', 380.00, 0, 'Cafetería', 'desayuno');

