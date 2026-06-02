const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { dbRun, dbGet, dbAll } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'helarte_pos_super_secret_key_987654';

// Middlewares
app.use(cors());
app.use(express.json());

// Servir frontend
app.use(express.static(path.join(__dirname, '../frontend')));

// --- MIDDLEWARES DE SEGURIDAD ---

// Autenticar Token JWT
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: 'Acceso no autorizado. Token faltante.' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Token inválido o vencido.' });
    }
    req.user = user;
    next();
  });
}

// Verificar Permiso Específico
function requirePermission(permissionName) {
  return async (req, res, next) => {
    try {
      // El rol 'root' tiene acceso a todo por defecto
      if (req.user.roleName === 'root') {
        return next();
      }

      const hasPermission = await dbGet(`
        SELECT 1 FROM role_permissions rp
        JOIN roles r ON rp.role_id = r.id
        JOIN permissions p ON rp.permission_id = p.id
        WHERE r.id = ? AND p.name = ?
      `, [req.user.roleId, permissionName]);

      if (!hasPermission) {
        return res.status(403).json({ error: `Permiso denegado. Requiere: ${permissionName}` });
      }
      next();
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error al verificar permisos del rol.' });
    }
  };
}

// --- ENDPOINTS DE AUTENTICACIÓN Y ROLES (RBAC) ---

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  
  if (!username || !password) {
    return res.status(400).json({ error: 'Usuario y contraseña son requeridos.' });
  }

  try {
    const user = await dbGet(`
      SELECT u.*, r.name as role_name 
      FROM users u 
      JOIN roles r ON u.role_id = r.id 
      WHERE u.username = ?
    `, [username]);

    if (!user) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    }

    // Verificar contraseña (soporta texto plano para pruebas y bcrypt para hash)
    let isPasswordCorrect = false;
    if (password === 'root123' && user.username === 'root') {
      isPasswordCorrect = true;
    } else {
      isPasswordCorrect = await bcrypt.compare(password, user.password_hash);
    }

    if (!isPasswordCorrect) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    }

    // Generar token JWT
    const token = jwt.sign(
      { userId: user.id, username: user.username, roleId: user.role_id, roleName: user.role_name },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role_name,
        fullName: user.full_name
      }
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor en el login.' });
  }
});

// Obtener todos los roles
app.get('/api/auth/roles', authenticateToken, async (req, res) => {
  try {
    const roles = await dbAll("SELECT * FROM roles WHERE name != 'root'");
    // Para cada rol, traer sus permisos asignados
    for (let r of roles) {
      const perms = await dbAll(`
        SELECT p.name FROM role_permissions rp
        JOIN permissions p ON rp.permission_id = p.id
        WHERE rp.role_id = ?
      `, [r.id]);
      r.permissions = perms.map(p => p.name);
    }
    res.json(roles);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener roles.' });
  }
});

// Crear un nuevo rol con permisos
app.post('/api/auth/roles', authenticateToken, requirePermission('manage_users'), async (req, res) => {
  const { name, description, permissions } = req.body; // permissions = array de strings con nombres de permisos
  if (!name) return res.status(400).json({ error: 'El nombre del rol es requerido.' });

  try {
    const newRol = await dbRun('INSERT INTO roles (name, description) VALUES (?, ?)', [name, description]);
    
    if (permissions && Array.isArray(permissions)) {
      for (const pName of permissions) {
        const perm = await dbGet('SELECT id FROM permissions WHERE name = ?', [pName]);
        if (perm) {
          await dbRun('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [newRol.id, perm.id]);
        }
      }
    }
    res.status(201).json({ id: newRol.id, name, description, permissions });
  } catch (err) {
    res.status(500).json({ error: 'Error al crear el rol.' });
  }
});

// Modificar un rol existente
app.put('/api/auth/roles/:id', authenticateToken, requirePermission('manage_users'), async (req, res) => {
  const { name, description, permissions } = req.body;
  const { id } = req.params;
  if (!name) return res.status(400).json({ error: 'El nombre del rol es requerido.' });

  try {
    await dbRun('UPDATE roles SET name = ?, description = ? WHERE id = ?', [name, description, id]);
    
    // Limpiar permisos antiguos
    await dbRun('DELETE FROM role_permissions WHERE role_id = ?', [id]);
    
    // Asignar nuevos permisos
    if (permissions && Array.isArray(permissions)) {
      for (const pName of permissions) {
        const perm = await dbGet('SELECT id FROM permissions WHERE name = ?', [pName]);
        if (perm) {
          await dbRun('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [id, perm.id]);
        }
      }
    }
    res.json({ id, name, description, permissions });
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar el rol.' });
  }
});

// Eliminar un rol existente
app.delete('/api/auth/roles/:id', authenticateToken, requirePermission('manage_users'), async (req, res) => {
  const { id } = req.params;
  const roleId = parseInt(id);

  // Regla de seguridad: Impedir eliminar roles base
  if (roleId === 1 || roleId === 2 || roleId === 3 || roleId === 4) {
    return res.status(400).json({ error: 'No se pueden eliminar los roles iniciales base del sistema.' });
  }

  try {
    // Comprobar si algún usuario está usando este rol
    const usersWithRole = await dbGet('SELECT COUNT(*) as count FROM users WHERE role_id = ?', [roleId]);
    if (usersWithRole.count > 0) {
      return res.status(400).json({ error: 'No se puede eliminar el rol porque está asignado a usuarios activos.' });
    }

    await dbRun('DELETE FROM roles WHERE id = ?', [roleId]);
    res.json({ message: 'Rol eliminado con éxito.' });
  } catch (err) {
    res.status(500).json({ error: 'Error al eliminar el rol.' });
  }
});

// Obtener permisos disponibles en el sistema
app.get('/api/auth/permissions', authenticateToken, async (req, res) => {
  try {
    const permissions = await dbAll('SELECT * FROM permissions');
    res.json(permissions);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener los permisos.' });
  }
});

// Obtener todos los usuarios
app.get('/api/auth/users', authenticateToken, async (req, res) => {
  try {
    const users = await dbAll(`
      SELECT u.id, u.username, u.full_name, u.role_id, u.created_at, r.name as role_name 
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE u.username != 'root'
    `);
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener usuarios.' });
  }
});

// Crear nuevo usuario
app.post('/api/auth/users', authenticateToken, requirePermission('manage_users'), async (req, res) => {
  const { username, password, role_id, full_name } = req.body;
  if (!username || !password || !role_id) {
    return res.status(400).json({ error: 'Nombre de usuario, contraseña y rol son requeridos.' });
  }

  try {
    const userExists = await dbGet('SELECT id FROM users WHERE username = ?', [username]);
    if (userExists) {
      return res.status(400).json({ error: 'El nombre de usuario ya existe.' });
    }

    const hash = bcrypt.hashSync(password, 10);
    const result = await dbRun(
      'INSERT INTO users (username, password_hash, role_id, full_name) VALUES (?, ?, ?, ?)',
      [username, hash, role_id, full_name]
    );

    res.status(201).json({ id: result.id, username, role_id, full_name });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al registrar el usuario.' });
  }
});

// --- ENDPOINTS DE CATÁLOGO (SABORES Y PRODUCTOS) ---

// CRUD Sabores (GET, POST, PUT, DELETE)
app.get('/api/flavors', authenticateToken, async (req, res) => {
  try {
    const flavors = await dbAll('SELECT * FROM flavors ORDER BY name ASC');
    res.json(flavors);
  } catch (err) {
    res.status(500).json({ error: 'Error al consultar sabores.' });
  }
});

app.post('/api/flavors', authenticateToken, requirePermission('manage_catalog'), async (req, res) => {
  const { name, stock_liters } = req.body;
  if (!name) return res.status(400).json({ error: 'El nombre del sabor es requerido.' });
  
  try {
    const result = await dbRun(
      'INSERT INTO flavors (name, stock_liters, status) VALUES (?, ?, ?)',
      [name, stock_liters || 10.0, 'active']
    );
    res.status(201).json({ id: result.id, name, stock_liters: stock_liters || 10.0, status: 'active' });
  } catch (err) {
    res.status(500).json({ error: 'El sabor ya existe o hay un error de base de datos.' });
  }
});

app.put('/api/flavors/:id', authenticateToken, requirePermission('manage_catalog'), async (req, res) => {
  const { name, stock_liters, status } = req.body;
  const { id } = req.params;

  try {
    await dbRun(
      'UPDATE flavors SET name = ?, stock_liters = ?, status = ? WHERE id = ?',
      [name, stock_liters, status, id]
    );
    res.json({ id, name, stock_liters, status });
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar el sabor.' });
  }
});

app.delete('/api/flavors/:id', authenticateToken, requirePermission('manage_catalog'), async (req, res) => {
  const { id } = req.params;
  try {
    await dbRun('DELETE FROM flavors WHERE id = ?', [id]);
    res.json({ message: 'Sabor eliminado exitosamente.' });
  } catch (err) {
    res.status(500).json({ error: 'No se puede eliminar el sabor ya que está relacionado a ventas previas.' });
  }
});

// CRUD Productos (GET, POST, PUT, DELETE)
app.get('/api/products', authenticateToken, async (req, res) => {
  try {
    const products = await dbAll('SELECT * FROM products ORDER BY name ASC');
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: 'Error al consultar productos.' });
  }
});

app.post('/api/products', authenticateToken, requirePermission('manage_catalog'), async (req, res) => {
  const { name, price, category, icon_type } = req.body;
  let required_flavors = req.body.required_flavors;
  if (!name || price === undefined) return res.status(400).json({ error: 'Nombre y precio son requeridos.' });

  if (category === 'Cafetería' || category === 'Bebidas') {
    required_flavors = 0;
  }

  try {
    const result = await dbRun(
      'INSERT INTO products (name, price, required_flavors, category, icon_type) VALUES (?, ?, ?, ?, ?)',
      [name, price, required_flavors || 0, category || 'Helados', icon_type || 'helado']
    );
    res.status(201).json({ 
      id: result.id, 
      name, 
      price, 
      required_flavors: required_flavors || 0,
      category: category || 'Helados',
      icon_type: icon_type || 'helado'
    });
  } catch (err) {
    res.status(500).json({ error: 'El producto ya existe o hay un error.' });
  }
});

app.put('/api/products/:id', authenticateToken, requirePermission('manage_catalog'), async (req, res) => {
  const { name, price, category, icon_type } = req.body;
  let required_flavors = req.body.required_flavors;
  const { id } = req.params;

  if (category === 'Cafetería' || category === 'Bebidas') {
    required_flavors = 0;
  }

  try {
    await dbRun(
      'UPDATE products SET name = ?, price = ?, required_flavors = ?, category = ?, icon_type = ? WHERE id = ?',
      [name, price, required_flavors, category, icon_type, id]
    );
    res.json({ id, name, price, required_flavors, category, icon_type });
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar el producto.' });
  }
});

app.delete('/api/products/:id', authenticateToken, requirePermission('manage_catalog'), async (req, res) => {
  const { id } = req.params;
  try {
    await dbRun('DELETE FROM products WHERE id = ?', [id]);
    res.json({ message: 'Producto eliminado exitosamente.' });
  } catch (err) {
    res.status(500).json({ error: 'No se puede eliminar el producto, ya fue vendido.' });
  }
});

// --- MÓDULO DE VENTAS (TOMA DE PEDIDOS) ---

// Registrar Venta (POST /api/sales)
app.post('/api/sales', authenticateToken, requirePermission('make_sales'), async (req, res) => {
  const { payment_method, items, notes } = req.body; // items = [{ product_id, quantity, unit_price, selected_flavors: [flavor_id1, flavor_id2] }]

  if (!payment_method || !items || !items.length) {
    return res.status(400).json({ error: 'Método de pago e items son requeridos.' });
  }

  try {
    // 1. Validar que la caja esté abierta
    const activeRegister = await dbGet("SELECT * FROM cash_registers WHERE status = 'open' LIMIT 1;");
    if (!activeRegister) {
      return res.status(400).json({ error: 'No hay ninguna sesión de caja abierta. Debe abrir la caja para vender.' });
    }

    // 2. Validar existencias de sabores si el producto los requiere
    for (const item of items) {
      if (item.selected_flavors && item.selected_flavors.length > 0) {
        for (const fId of item.selected_flavors) {
          const flavor = await dbGet('SELECT * FROM flavors WHERE id = ?', [fId]);
          if (!flavor) {
            return res.status(400).json({ error: `El sabor con ID ${fId} no existe.` });
          }
          if (flavor.status === 'inactive') {
            return res.status(400).json({ error: `El sabor "${flavor.name}" no está activo.` });
          }
          
          // Porción estimada por bola de helado: 1 unidad
          const needed = 1 * item.quantity;
          if (flavor.stock_liters < needed) {
            return res.status(400).json({ 
              error: `Stock insuficiente para el sabor "${flavor.name}". Disponible: ${flavor.stock_liters.toFixed(0)} Uds, requerido: ${needed.toFixed(0)} Uds.` 
            });
          }
        }
      }
    }

    // 3. Calcular el total del pedido
    let calculatedTotal = 0;
    for (const item of items) {
      calculatedTotal += item.unit_price * item.quantity;
    }

    // 4. Crear el pedido (Order)
    const orderResult = await dbRun(`
      INSERT INTO orders (cash_register_id, user_id, total, payment_method, kds_status, notes) 
      VALUES (?, ?, ?, ?, 'pending', ?)
    `, [activeRegister.id, req.user.userId, calculatedTotal, payment_method, notes || '']);

    const orderId = orderResult.id;

    // 5. Crear los items de la orden, asignar sabores y reducir inventario
    for (const item of items) {
      const itemSubtotal = item.unit_price * item.quantity;
      const itemResult = await dbRun(`
        INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal)
        VALUES (?, ?, ?, ?, ?)
      `, [orderId, item.product_id, item.quantity, item.unit_price, itemSubtotal]);

      const orderItemId = itemResult.id;

      if (item.selected_flavors && item.selected_flavors.length > 0) {
        for (const fId of item.selected_flavors) {
          // Relacionar sabor al item de la orden
          await dbRun(`
            INSERT INTO order_item_flavors (order_item_id, flavor_id) 
            VALUES (?, ?)
          `, [orderItemId, fId]);

          // Reducir stock del sabor (1 Unidad por porción por cantidad)
          const reduction = 1 * item.quantity;
          await dbRun(`
            UPDATE flavors SET stock_liters = MAX(0, stock_liters - ?) WHERE id = ?
          `, [reduction, fId]);
        }
      }
    }

    // 6. Actualizar el flujo de caja en caliente
    if (payment_method === 'Efectivo') {
      // El efectivo esperado aumenta en caja
      await dbRun(`
        UPDATE cash_registers 
        SET expected_cash = expected_cash + ? 
        WHERE id = ?
      `, [calculatedTotal, activeRegister.id]);
    }

    res.status(201).json({ 
      message: 'Venta procesada con éxito.', 
      orderId, 
      total: calculatedTotal 
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al procesar la venta en la base de datos.' });
  }
});

// Consultar Ventas del turno activo
app.get('/api/sales', authenticateToken, async (req, res) => {
  try {
    const activeRegister = await dbGet("SELECT id FROM cash_registers WHERE status = 'open' LIMIT 1;");
    if (!activeRegister) {
      return res.json([]);
    }

    const orders = await dbAll(`
      SELECT o.id, o.total, o.payment_method, o.created_at, o.notes, u.username as cashier 
      FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE o.cash_register_id = ?
      ORDER BY o.created_at DESC
    `, [activeRegister.id]);

    for (let order of orders) {
      const items = await dbAll(`
        SELECT oi.*, p.name as product_name
        FROM order_items oi
        JOIN products p ON oi.product_id = p.id
        WHERE oi.order_id = ?
      `, [order.id]);

      for (let item of items) {
        const flavors = await dbAll(`
          SELECT f.name FROM order_item_flavors oif
          JOIN flavors f ON oif.flavor_id = f.id
          WHERE oif.order_item_id = ?
        `, [item.id]);
        item.flavors = flavors.map(f => f.name);
      }
      order.items = items;
    }

    res.json(orders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener el historial de ventas.' });
  }
});

// --- MÓDULO DE COMANDAS DIGITALES (KDS) ---

// Obtener comandas pendientes
app.get('/api/kds/pending', authenticateToken, async (req, res) => {
  try {
    const activeRegister = await dbGet("SELECT id FROM cash_registers WHERE status = 'open' LIMIT 1;");
    if (!activeRegister) {
      return res.json([]);
    }

    const orders = await dbAll(`
      SELECT o.id, o.created_at, o.notes, u.username as cashier 
      FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE o.cash_register_id = ? AND o.kds_status = 'pending'
      ORDER BY o.created_at ASC
    `, [activeRegister.id]);

    for (let order of orders) {
      const items = await dbAll(`
        SELECT oi.*, p.name as product_name
        FROM order_items oi
        JOIN products p ON oi.product_id = p.id
        WHERE oi.order_id = ?
      `, [order.id]);

      for (let item of items) {
        const flavors = await dbAll(`
          SELECT f.name FROM order_item_flavors oif
          JOIN flavors f ON oif.flavor_id = f.id
          WHERE oif.order_item_id = ?
        `, [item.id]);
        item.flavors = flavors.map(f => f.name);
      }
      order.items = items;
    }

    res.json(orders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener comandas pendientes.' });
  }
});

// Despachar comanda
app.post('/api/kds/dispatch/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  try {
    await dbRun("UPDATE orders SET kds_status = 'completed_kds' WHERE id = ?", [id]);
    res.json({ message: 'Comanda despachada.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al despachar la comanda.' });
  }
});


// --- MÓDULO DE FINANZAS (CAJA Y GASTOS) ---

// Registrar Gasto (POST /api/finance/expenses)
app.post('/api/finance/expenses', authenticateToken, requirePermission('manage_finance'), async (req, res) => {
  const { concept, amount, date } = req.body;
  if (!concept || !amount || !date) {
    return res.status(400).json({ error: 'Concepto, monto y fecha son requeridos.' });
  }

  try {
    // 1. Validar que la caja esté abierta
    const activeRegister = await dbGet("SELECT * FROM cash_registers WHERE status = 'open' LIMIT 1;");
    if (!activeRegister) {
      return res.status(400).json({ error: 'Debe abrir la caja para registrar gastos.' });
    }

    // 2. Insertar el gasto
    const result = await dbRun(`
      INSERT INTO expenses (cash_register_id, concept, amount, date, created_by)
      VALUES (?, ?, ?, ?, ?)
    `, [activeRegister.id, concept, amount, date, req.user.userId]);

    // 3. Restar el gasto del efectivo esperado en caja
    await dbRun(`
      UPDATE cash_registers 
      SET expected_cash = MAX(0, expected_cash - ?) 
      WHERE id = ?
    `, [amount, activeRegister.id]);

    res.status(201).json({ id: result.id, concept, amount, date });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al registrar el gasto.' });
  }
});

// Listar Gastos del turno activo
app.get('/api/finance/expenses', authenticateToken, async (req, res) => {
  try {
    const activeRegister = await dbGet("SELECT id FROM cash_registers WHERE status = 'open' LIMIT 1;");
    if (!activeRegister) {
      return res.json([]);
    }

    const expenses = await dbAll(`
      SELECT e.*, u.username as creator 
      FROM expenses e
      JOIN users u ON e.created_by = u.id
      WHERE e.cash_register_id = ?
      ORDER BY e.created_at DESC
    `, [activeRegister.id]);

    res.json(expenses);
  } catch (err) {
    res.status(500).json({ error: 'Error al consultar gastos.' });
  }
});

// Consultar Caja Activa (GET /api/finance/cash-register/active)
app.get('/api/finance/cash-register/active', authenticateToken, async (req, res) => {
  try {
    const activeRegister = await dbGet(`
      SELECT cr.*, u.username as opened_by_name 
      FROM cash_registers cr
      JOIN users u ON cr.opened_by = u.id
      WHERE cr.status = 'open' 
      LIMIT 1;
    `);
    if (activeRegister) {
      const orderCount = await dbGet(`
        SELECT COUNT(*) as count FROM orders 
        WHERE cash_register_id = ? AND status = 'completed'
      `, [activeRegister.id]);
      activeRegister.order_count = orderCount.count || 0;
    }
    res.json(activeRegister || null);
  } catch (err) {
    res.status(500).json({ error: 'Error al verificar estado de la caja.' });
  }
});

// Abrir Caja (POST /api/finance/cash-register/open)
app.post('/api/finance/cash-register/open', authenticateToken, requirePermission('manage_finance'), async (req, res) => {
  const { initial_cash } = req.body;
  const initial = parseFloat(initial_cash) || 0.0;

  try {
    const activeRegister = await dbGet("SELECT id FROM cash_registers WHERE status = 'open' LIMIT 1;");
    if (activeRegister) {
      return res.status(400).json({ error: 'Ya existe un turno de caja abierto.' });
    }

    const result = await dbRun(`
      INSERT INTO cash_registers (opened_by, initial_cash, expected_cash, status)
      VALUES (?, ?, ?, 'open')
    `, [req.user.userId, initial, initial]);

    res.status(201).json({ id: result.id, initial_cash: initial, status: 'open' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al abrir la caja.' });
  }
});

// Consolidar/Cuadre de Caja Actual (GET /api/finance/cash-register/summary)
app.get('/api/finance/cash-register/summary', authenticateToken, requirePermission('manage_finance'), async (req, res) => {
  try {
    const activeRegister = await dbGet("SELECT * FROM cash_registers WHERE status = 'open' LIMIT 1;");
    if (!activeRegister) {
      return res.status(400).json({ error: 'No hay ninguna caja abierta actualmente.' });
    }

    // Ventas en Efectivo
    const cashSales = await dbGet(`
      SELECT SUM(total) as total FROM orders 
      WHERE cash_register_id = ? AND payment_method = 'Efectivo' AND status = 'completed'
    `, [activeRegister.id]);

    // Ventas por Transferencia
    const transferSales = await dbGet(`
      SELECT SUM(total) as total FROM orders 
      WHERE cash_register_id = ? AND payment_method = 'Transferencia' AND status = 'completed'
    `, [activeRegister.id]);

    // Total de Gastos
    const totalExpenses = await dbGet(`
      SELECT SUM(amount) as total FROM expenses 
      WHERE cash_register_id = ?
    `, [activeRegister.id]);

    const salesEfectivo = cashSales.total || 0;
    const salesTransfer = transferSales.total || 0;
    const gastos = totalExpenses.total || 0;
    
    // Cálculo automático del total esperado en caja: (Monto Inicial + Ventas en efectivo) - Gastos
    const expected = (activeRegister.initial_cash + salesEfectivo) - gastos;

    res.json({
      cash_register_id: activeRegister.id,
      opened_at: activeRegister.opened_at,
      initial_cash: activeRegister.initial_cash,
      sales_cash: salesEfectivo,
      sales_transfer: salesTransfer,
      total_expenses: gastos,
      expected_cash: expected
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al generar el cuadre de caja.' });
  }
});

// Reporte Detallado de Caja y Ventas
app.get('/api/finance/cash-register/report', authenticateToken, requirePermission('manage_finance'), async (req, res) => {
  try {
    const activeRegister = await dbGet("SELECT cr.*, u.username as cashier_name FROM cash_registers cr JOIN users u ON cr.opened_by = u.id WHERE cr.status = 'open' LIMIT 1;");
    if (!activeRegister) {
      return res.status(400).json({ error: 'No hay ninguna caja abierta actualmente.' });
    }

    const cashSales = await dbGet("SELECT SUM(total) as total FROM orders WHERE cash_register_id = ? AND payment_method = 'Efectivo' AND status = 'completed'", [activeRegister.id]);
    const transferSales = await dbGet("SELECT SUM(total) as total FROM orders WHERE cash_register_id = ? AND payment_method = 'Transferencia' AND status = 'completed'", [activeRegister.id]);
    const totalExpenses = await dbGet("SELECT SUM(amount) as total FROM expenses WHERE cash_register_id = ?", [activeRegister.id]);

    const salesEfectivo = cashSales.total || 0;
    const salesTransfer = transferSales.total || 0;
    const gastos = totalExpenses.total || 0;
    const expected = (activeRegister.initial_cash + salesEfectivo) - gastos;

    // Obtener cantidades vendidas agrupadas por producto
    const itemsSold = await dbAll(`
      SELECT p.name as product_name, SUM(oi.quantity) as total_qty, SUM(oi.subtotal) as total_revenue, p.category
      FROM order_items oi
      JOIN products p ON oi.product_id = p.id
      JOIN orders o ON oi.order_id = o.id
      WHERE o.cash_register_id = ? AND o.status = 'completed'
      GROUP BY p.id
      ORDER BY total_qty DESC
    `, [activeRegister.id]);

    res.json({
      register: {
        id: activeRegister.id,
        opened_at: activeRegister.opened_at,
        opened_by: activeRegister.cashier_name,
        initial_cash: activeRegister.initial_cash,
        sales_cash: salesEfectivo,
        sales_transfer: salesTransfer,
        total_expenses: gastos,
        expected_cash: expected
      },
      items_sold: itemsSold
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al generar el reporte detallado de ventas.' });
  }
});

// Cerrar Caja (POST /api/finance/cash-register/close)
app.post('/api/finance/cash-register/close', authenticateToken, requirePermission('manage_finance'), async (req, res) => {
  const { actual_cash } = req.body;
  if (actual_cash === undefined) {
    return res.status(400).json({ error: 'El monto real contado en caja es requerido para el cierre.' });
  }

  const actual = parseFloat(actual_cash);

  try {
    const activeRegister = await dbGet("SELECT * FROM cash_registers WHERE status = 'open' LIMIT 1;");
    if (!activeRegister) {
      return res.status(400).json({ error: 'No hay ninguna caja abierta para cerrar.' });
    }

    // Obtener los datos del cuadre actual
    const cashSales = await dbGet(`
      SELECT SUM(total) as total FROM orders 
      WHERE cash_register_id = ? AND payment_method = 'Efectivo' AND status = 'completed'
    `, [activeRegister.id]);

    const totalExpenses = await dbGet(`
      SELECT SUM(amount) as total FROM expenses 
      WHERE cash_register_id = ?
    `, [activeRegister.id]);

    const salesEfectivo = cashSales.total || 0;
    const gastos = totalExpenses.total || 0;
    
    // Monto esperado
    const expected = (activeRegister.initial_cash + salesEfectivo) - gastos;
    const difference = actual - expected;

    await dbRun(`
      UPDATE cash_registers 
      SET closed_at = CURRENT_TIMESTAMP, 
          closed_by = ?, 
          expected_cash = ?, 
          actual_cash = ?, 
          difference = ?, 
          status = 'closed'
      WHERE id = ?
    `, [req.user.userId, expected, actual, difference, activeRegister.id]);

    res.json({
      message: 'Caja cerrada exitosamente.',
      closed_register: {
        id: activeRegister.id,
        initial_cash: activeRegister.initial_cash,
        expected_cash: expected,
        actual_cash: actual,
        difference: difference,
        status: 'closed'
      }
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al cerrar la caja en la base de datos.' });
  }
});


// Levantar servidor
app.listen(PORT, () => {
  console.log(`Servidor HELARTE POS corriendo en http://localhost:${PORT}`);
});
