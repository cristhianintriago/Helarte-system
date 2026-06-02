const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, '..', 'helarte.db');
const db = new sqlite3.Database(dbPath);

// Activar soporte de llaves foráneas
db.run('PRAGMA foreign_keys = ON;');

// Envolver métodos en Promesas para un código más limpio y moderno (async/await)
const dbRun = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
};

const dbGet = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

const dbAll = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

// Inicializar y sembrar la base de datos
async function initDatabase() {
  try {
    // 1. Roles
    await dbRun(`
      CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT
      );
    `);

    // 2. Permisos
    await dbRun(`
      CREATE TABLE IF NOT EXISTS permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT
      );
    `);

    // 3. Relación Roles - Permisos
    await dbRun(`
      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id INTEGER,
        permission_id INTEGER,
        PRIMARY KEY (role_id, permission_id),
        FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
        FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
      );
    `);

    // 4. Usuarios
    await dbRun(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role_id INTEGER NOT NULL,
        full_name TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (role_id) REFERENCES roles(id)
      );
    `);

    // 5. Sabores (Inventario)
    await dbRun(`
      CREATE TABLE IF NOT EXISTS flavors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        stock_liters REAL DEFAULT 10.0,
        status TEXT DEFAULT 'active' CHECK(status IN ('active', 'inactive'))
      );
    `);

    // 6. Productos
    await dbRun(`
      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        price REAL NOT NULL,
        required_flavors INTEGER DEFAULT 0,
        category TEXT DEFAULT 'Helados',
        icon_type TEXT DEFAULT 'helado'
      );
    `);

    // 7. Cajas Registradoras (Turnos)
    await dbRun(`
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
    `);

    // 8. Ventas (Pedidos)
    await dbRun(`
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cash_register_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        total REAL NOT NULL,
        payment_method TEXT NOT NULL CHECK(payment_method IN ('Efectivo', 'Transferencia')),
        status TEXT DEFAULT 'completed' CHECK(status IN ('completed', 'cancelled')),
        kds_status TEXT DEFAULT 'pending' CHECK(kds_status IN ('pending', 'completed_kds')),
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (cash_register_id) REFERENCES cash_registers(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      );
    `);

    // Migración para añadir kds_status si la tabla ya existía sin ella
    try {
      await dbRun("ALTER TABLE orders ADD COLUMN kds_status TEXT DEFAULT 'pending';");
      console.log('Columna kds_status agregada a la tabla orders.');
    } catch (e) {
      // Ignorar si la columna ya existe
    }

    // Migración para añadir la columna notes si la tabla ya existía sin ella
    try {
      await dbRun("ALTER TABLE orders ADD COLUMN notes TEXT;");
      console.log('Columna notes agregada a la tabla orders.');
    } catch (e) {
      // Ignorar si la columna ya existe
    }

    // 9. Items de Venta
    await dbRun(`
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
    `);

    // 10. Sabores del Item
    await dbRun(`
      CREATE TABLE IF NOT EXISTS order_item_flavors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_item_id INTEGER NOT NULL,
        flavor_id INTEGER NOT NULL,
        FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE,
        FOREIGN KEY (flavor_id) REFERENCES flavors(id) ON DELETE CASCADE
      );
    `);

    // 11. Gastos
    await dbRun(`
      CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cash_register_id INTEGER NOT NULL,
        concept TEXT NOT NULL,
        amount REAL NOT NULL CHECK(amount > 0),
        date TEXT NOT NULL,
        created_by INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (cash_register_id) REFERENCES cash_registers(id),
        FOREIGN KEY (created_by) REFERENCES users(id)
      );
    `);

    // Sembrado de Datos Iniciales (Solo si la tabla de roles está vacía)
    const roleCount = await dbGet('SELECT COUNT(*) AS count FROM roles;');
    if (roleCount.count === 0) {
      console.log('Sembrando datos iniciales en la base de datos...');

      // Insertar Roles
      const rRoot = await dbRun("INSERT INTO roles (name, description) VALUES ('root', 'Acceso total');");
      const rAdmin = await dbRun("INSERT INTO roles (name, description) VALUES ('Administrador', 'Gestión de catálogo, usuarios y finanzas');");
      const rCajero = await dbRun("INSERT INTO roles (name, description) VALUES ('Cajero', 'Registro de ventas y gastos de turno');");
      const rEmpleado = await dbRun("INSERT INTO roles (name, description) VALUES ('Empleado', 'Solo ventas');");

      // Insertar Permisos
      const pUsers = await dbRun("INSERT INTO permissions (name, description) VALUES ('manage_users', 'Creación y modificación de usuarios y roles');");
      const pCatalog = await dbRun("INSERT INTO permissions (name, description) VALUES ('manage_catalog', 'Modificación de productos y sabores');");
      const pSales = await dbRun("INSERT INTO permissions (name, description) VALUES ('make_sales', 'Cobrar pedidos');");
      const pFinance = await dbRun("INSERT INTO permissions (name, description) VALUES ('manage_finance', 'Control de caja y gastos');");

      // Asignar Permisos a Roles
      // root -> todos
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rRoot.id, pUsers.id]);
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rRoot.id, pCatalog.id]);
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rRoot.id, pSales.id]);
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rRoot.id, pFinance.id]);

      // Admin -> catálogo, ventas, finanzas
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rAdmin.id, pCatalog.id]);
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rAdmin.id, pSales.id]);
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rAdmin.id, pFinance.id]);

      // Cajero -> ventas, finanzas (solo gastos)
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rCajero.id, pSales.id]);
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rCajero.id, pFinance.id]);

      // Empleado -> ventas
      await dbRun("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?);", [rEmpleado.id, pSales.id]);

      // Crear usuario Maestro "root" con contraseña "root123"
      const rootPasswordHash = bcrypt.hashSync('root123', 10);
      await dbRun(
        "INSERT INTO users (username, password_hash, role_id, full_name) VALUES (?, ?, ?, ?);",
        ['root', rootPasswordHash, rRoot.id, 'Administrador Root']
      );

      // Crear Sabores Iniciales
      const defaultFlavors = [
        'Frutilla a la Crema', 'Chocolate Suizo', 'Dulce de Leche Granizado',
        'Vainilla Split', 'Limón al Agua', 'Menta Granizada',
        'Maracuyá', 'Pistacho Cremoso'
      ];
      for (const flavor of defaultFlavors) {
        await dbRun("INSERT INTO flavors (name, stock_liters, status) VALUES (?, ?, ?);", [flavor, 15.0, 'active']);
      }

      // Crear Productos Iniciales
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Copa Helarte (2 Sabores)', 450.00, 2, 'Helados', 'helado']);
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Barquillo Simple (1 Sabor)', 250.00, 1, 'Helados', 'helado']);
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Tarrina Familiar (3 Sabores)', 850.00, 3, 'Helados', 'helado']);
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Paleta de Agua Frutal', 120.00, 0, 'Helados', 'helado']);
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Agua Mineral 500ml', 100.00, 0, 'Bebidas', 'bebida']);
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Licuado de Frutilla con Leche', 320.00, 0, 'Bebidas', 'bebida']);
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Waffle Helarte con Frutas', 480.00, 0, 'Cafetería', 'desayuno']);
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Café con 2 Medialunas', 250.00, 0, 'Cafetería', 'desayuno']);
      await dbRun("INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?);", ['Tostado Jamón y Queso', 380.00, 0, 'Cafetería', 'desayuno']);

      console.log('Sembrado completado con éxito.');
    }
  } catch (error) {
    console.error('Error al inicializar la base de datos:', error);
  }
}

// Ejecutar inicialización
initDatabase();

module.exports = {
  db,
  dbRun,
  dbGet,
  dbAll
};
