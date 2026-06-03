/* ==========================================
   LÓGICA DEL CLIENTE (SPA): HELARTE POS
   CONEXIÓN DUAL: MOCK LOCAL STORAGE / API REST
   ========================================== */

// --- CONFIGURACIÓN & ESTADO GLOBAL ---
const API_URL = 'http://localhost:3000/api';
let isDemoMode = true;
let currentUser = null;
let currentToken = null;
let activeRegister = null;
let cart = [];
let currentSelectedProductForModal = null;
let activeCategoryFilter = 'Todos';

// Datos por Defecto para Simulación Local (Demo Mode)
const DEFAULT_MOCK_DB = {
  roles: [
    { id: 1, name: 'root', description: 'Acceso total', permissions: ['manage_users', 'manage_catalog', 'make_sales', 'manage_finance'] },
    { id: 2, name: 'Administrador', description: 'Gestión de catálogo, usuarios y finanzas', permissions: ['manage_catalog', 'make_sales', 'manage_finance'] },
    { id: 3, name: 'Cajero', description: 'Registro de ventas y gastos de turno', permissions: ['make_sales', 'manage_finance'] },
    { id: 4, name: 'Empleado', description: 'Solo ventas', permissions: ['make_sales'] }
  ],
  permissions: [
    { id: 1, name: 'manage_users', description: 'Creación y modificación de usuarios y roles' },
    { id: 2, name: 'manage_catalog', description: 'Modificación de productos y sabores' },
    { id: 3, name: 'make_sales', description: 'Cobrar pedidos' },
    { id: 4, name: 'manage_finance', description: 'Control de caja y gastos' }
  ],
  users: [
    { id: 1, username: 'root', password_hash: 'root123', role_id: 1, role_name: 'root', full_name: 'Administrador Maestro' }
  ],
  flavors: [
    { id: 1, name: 'Frutilla a la Crema', stock_liters: 15.0, status: 'active' },
    { id: 2, name: 'Chocolate Suizo', stock_liters: 12.4, status: 'active' },
    { id: 3, name: 'Dulce de Leche Granizado', stock_liters: 18.0, status: 'active' },
    { id: 4, name: 'Vainilla Split', stock_liters: 8.5, status: 'active' },
    { id: 5, name: 'Limón al Agua', stock_liters: 10.0, status: 'active' },
    { id: 6, name: 'Menta Granizada', stock_liters: 9.0, status: 'active' },
    { id: 7, name: 'Maracuyá', stock_liters: 6.2, status: 'active' },
    { id: 8, name: 'Pistacho Cremoso', stock_liters: 7.5, status: 'active' }
  ],
  products: [
    { id: 1, name: 'Copa Helarte (2 Sabores)', price: 450.00, required_flavors: 2, category: 'Helados', icon_type: 'helado' },
    { id: 2, name: 'Barquillo Simple (1 Sabor)', price: 250.00, required_flavors: 1, category: 'Helados', icon_type: 'helado' },
    { id: 3, name: 'Tarrina Familiar (3 Sabores)', price: 850.00, required_flavors: 3, category: 'Helados', icon_type: 'helado' },
    { id: 4, name: 'Paleta de Agua Frutal', price: 120.00, required_flavors: 0, category: 'Helados', icon_type: 'helado' },
    { id: 5, name: 'Agua Mineral 500ml', price: 100.00, required_flavors: 0, category: 'Bebidas', icon_type: 'bebida' },
    { id: 6, name: 'Licuado de Frutilla con Leche', price: 320.00, required_flavors: 0, category: 'Bebidas', icon_type: 'bebida' },
    { id: 7, name: 'Waffle Helarte con Frutas', price: 480.00, required_flavors: 0, category: 'Cafetería', icon_type: 'desayuno' },
    { id: 8, name: 'Café con 2 Medialunas', price: 250.00, required_flavors: 0, category: 'Cafetería', icon_type: 'desayuno' },
    { id: 9, name: 'Tostado Jamón y Queso', price: 380.00, required_flavors: 0, category: 'Cafetería', icon_type: 'desayuno' }
  ],
  cash_registers: [],
  orders: [],
  expenses: []
};

// Cargar Base de Datos Simulada en LocalStorage
function getMockDB() {
  let db = localStorage.getItem('helarte_db');
  if (!db) {
    localStorage.setItem('helarte_db', JSON.stringify(DEFAULT_MOCK_DB));
    return DEFAULT_MOCK_DB;
  }
  
  let parsedDb = JSON.parse(db);
  
  // Migración: Cambiar "Desayunos" a "Cafetería" en productos existentes
  let migrated = false;
  if (parsedDb.products) {
    parsedDb.products.forEach(p => {
      if (p.category === 'Desayunos') {
        p.category = 'Cafetería';
        migrated = true;
      }
    });
  }
  if (migrated) {
    saveMockDB(parsedDb);
  }
  
  return parsedDb;
}

function saveMockDB(db) {
  localStorage.setItem('helarte_db', JSON.stringify(db));
}

// --- DETECTAR CONEXIÓN CON EL SERVIDOR BACKEND ---
async function checkServerConnection() {
  const modeBadge = document.getElementById('mode-badge');
  const modeText = document.getElementById('mode-text');
  
  try {
    const response = await fetch(`${API_URL}/flavors`, {
      method: 'GET',
      headers: { 'Authorization': 'Bearer test' } // Solo para ping
    });
    isDemoMode = false;
    modeBadge.style.display = 'flex';
    modeBadge.className = 'mode-badge online';
    modeText.textContent = 'Versión Final (Licenciado)';
    console.log('Modo de operación: API REST Backend Activa.');
  } catch (error) {
    isDemoMode = true;
    modeBadge.style.display = 'none';
    modeBadge.className = 'mode-badge online'; // Mantenemos el estilo verde para Versión Final
    modeText.textContent = 'Versión Final (Local)';
    console.log('Servidor no disponible. Modo de operación: Simulación Local (LocalStorage).');
  }
}

// --- CLIENTE DE LLAMADAS API (ABSTRACCIÓN DE PETICIONES) ---
async function apiCall(endpoint, method = 'GET', body = null) {
  if (isDemoMode) {
    return handleMockRequest(endpoint, method, body);
  }

  const headers = { 'Content-Type': 'application/json' };
  if (currentToken) {
    headers['Authorization'] = `Bearer ${currentToken}`;
  }

  const options = { method, headers };
  if (body) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(`${API_URL}${endpoint}`, options);
  const data = await res.json();
  
  if (!res.ok) {
    throw new Error(data.error || 'Ocurrió un error en la solicitud.');
  }
  return data;
}

// --- MOTOR DE SIMULACIÓN LOCAL (MOCK BACKEND) ---
function handleMockRequest(endpoint, method, body) {
  return new Promise((resolve, reject) => {
    let db = getMockDB();
    
    // Login
    if (endpoint === '/auth/login' && method === 'POST') {
      const { username, password } = body;
      const user = db.users.find(u => u.username === username);
      if (user && (password === 'root123' || password === user.password_hash)) {
        resolve({
          token: `mock_jwt_token_for_${user.username}`,
          user: { id: user.id, username: user.username, role: user.role_name || 'root', fullName: user.full_name }
        });
      } else {
        reject(new Error('Usuario o contraseña incorrectos.'));
      }
    }
    // Roles
    else if (endpoint === '/auth/roles' && method === 'GET') {
      resolve(db.roles.filter(r => r.name !== 'root'));
    }
    else if (endpoint === '/auth/roles' && method === 'POST') {
      const { name, description, permissions } = body;
      const newRole = { id: db.roles.length + 1, name, description, permissions };
      db.roles.push(newRole);
      saveMockDB(db);
      resolve(newRole);
    }
    else if (endpoint.startsWith('/auth/roles/') && method === 'PUT') {
      const id = parseInt(endpoint.split('/')[3]);
      const { name, description, permissions } = body;
      const idx = db.roles.findIndex(r => r.id === id);
      if (idx !== -1) {
        db.roles[idx] = { ...db.roles[idx], name, description, permissions };
        saveMockDB(db);
        resolve(db.roles[idx]);
      } else reject(new Error('Rol no encontrado.'));
    }
    else if (endpoint.startsWith('/auth/roles/') && method === 'DELETE') {
      const id = parseInt(endpoint.split('/')[3]);
      if (id === 1 || id === 2 || id === 3 || id === 4) {
        reject(new Error('No se pueden eliminar los roles base del sistema (root, Administrador, Cajero, Empleado).'));
        return;
      }
      if (db.users.some(u => u.role_id === id)) {
        reject(new Error('No se puede eliminar el rol porque está asignado a usuarios activos.'));
        return;
      }
      db.roles = db.roles.filter(r => r.id !== id);
      saveMockDB(db);
      resolve({ message: 'Rol eliminado con éxito.' });
    }
    // Permisos
    else if (endpoint === '/auth/permissions' && method === 'GET') {
      resolve(db.permissions);
    }
    // Usuarios
    else if (endpoint === '/auth/users' && method === 'GET') {
      resolve(db.users.filter(u => u.username !== 'root'));
    }
    else if (endpoint === '/auth/users' && method === 'POST') {
      const { username, password, role_id, full_name } = body;
      if (db.users.some(u => u.username === username)) {
        reject(new Error('El nombre de usuario ya existe.'));
        return;
      }
      const role = db.roles.find(r => r.id == role_id);
      const newUser = {
        id: db.users.length + 1,
        username,
        password_hash: password, // Texto plano en demo
        role_id: parseInt(role_id),
        role_name: role ? role.name : 'Empleado',
        full_name,
        created_at: new Date().toISOString()
      };
      db.users.push(newUser);
      saveMockDB(db);
      resolve(newUser);
    }
    // Sabores
    else if (endpoint === '/flavors' && method === 'GET') {
      resolve(db.flavors);
    }
    else if (endpoint === '/flavors' && method === 'POST') {
      const { name, stock_liters } = body;
      if (db.flavors.some(f => f.name.toLowerCase() === name.toLowerCase())) {
        reject(new Error('El sabor ya existe en catálogo.'));
        return;
      }
      const newFlavor = { id: db.flavors.length + 1, name, stock_liters: parseFloat(stock_liters), status: 'active' };
      db.flavors.push(newFlavor);
      saveMockDB(db);
      resolve(newFlavor);
    }
    else if (endpoint.startsWith('/flavors/') && method === 'PUT') {
      const id = parseInt(endpoint.split('/')[2]);
      const { name, stock_liters, status } = body;
      const idx = db.flavors.findIndex(f => f.id === id);
      if (idx !== -1) {
        db.flavors[idx] = { ...db.flavors[idx], name, stock_liters: parseFloat(stock_liters), status };
        saveMockDB(db);
        resolve(db.flavors[idx]);
      } else reject(new Error('Sabor no encontrado.'));
    }
    else if (endpoint.startsWith('/flavors/') && method === 'DELETE') {
      const id = parseInt(endpoint.split('/')[2]);
      db.flavors = db.flavors.filter(f => f.id !== id);
      saveMockDB(db);
      resolve({ message: 'Sabor eliminado' });
    }
    // Productos
    else if (endpoint === '/products' && method === 'GET') {
      resolve(db.products);
    }
    else if (endpoint === '/products' && method === 'POST') {
      const { name, price, category, icon_type } = body;
      let required_flavors = body.required_flavors;
      if (category === 'Cafetería' || category === 'Bebidas') {
        required_flavors = 0;
      }
      if (db.products.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        reject(new Error('El producto ya existe.'));
        return;
      }
      const newProd = { 
        id: db.products.length + 1, 
        name, 
        price: parseFloat(price), 
        required_flavors: parseInt(required_flavors || 0),
        category: category || 'Helados',
        icon_type: icon_type || 'helado'
      };
      db.products.push(newProd);
      saveMockDB(db);
      resolve(newProd);
    }
    else if (endpoint.startsWith('/products/') && method === 'PUT') {
      const id = parseInt(endpoint.split('/')[2]);
      const { name, price, category, icon_type } = body;
      let required_flavors = body.required_flavors;
      if (category === 'Cafetería' || category === 'Bebidas') {
        required_flavors = 0;
      }
      const idx = db.products.findIndex(p => p.id === id);
      if (idx !== -1) {
        db.products[idx] = { 
          id, 
          name, 
          price: parseFloat(price), 
          required_flavors: parseInt(required_flavors || 0),
          category: category || 'Helados',
          icon_type: icon_type || 'helado'
        };
        saveMockDB(db);
        resolve(db.products[idx]);
      } else reject(new Error('Producto no encontrado.'));
    }
    else if (endpoint.startsWith('/products/') && method === 'DELETE') {
      const id = parseInt(endpoint.split('/')[2]);
      db.products = db.products.filter(p => p.id !== id);
      saveMockDB(db);
      resolve({ message: 'Producto eliminado' });
    }
    // Caja Registradora
    else if (endpoint === '/finance/cash-register/active' && method === 'GET') {
      const active = db.cash_registers.find(cr => cr.status === 'open');
      if (active) {
        const completedOrders = db.orders.filter(o => o.cash_register_id === active.id && o.status === 'completed');
        active.order_count = completedOrders.length;
      }
      resolve(active || null);
    }
    else if (endpoint === '/finance/cash-register/open' && method === 'POST') {
      const { initial_cash } = body;
      const active = db.cash_registers.find(cr => cr.status === 'open');
      if (active) {
        reject(new Error('Ya existe una caja abierta.'));
        return;
      }
      const newReg = {
        id: db.cash_registers.length + 1,
        opened_at: new Date().toISOString(),
        closed_at: null,
        opened_by: currentUser ? currentUser.id : 1,
        opened_by_name: currentUser ? currentUser.username : 'root',
        initial_cash: parseFloat(initial_cash),
        expected_cash: parseFloat(initial_cash),
        status: 'open'
      };
      db.cash_registers.push(newReg);
      saveMockDB(db);
      resolve(newReg);
    }
    else if (endpoint === '/finance/cash-register/summary' && method === 'GET') {
      const active = db.cash_registers.find(cr => cr.status === 'open');
      if (!active) {
        reject(new Error('No hay caja abierta.'));
        return;
      }
      const orders = db.orders.filter(o => o.cash_register_id === active.id && o.status === 'completed');
      const expenses = db.expenses.filter(e => e.cash_register_id === active.id);
      
      const salesCash = orders.filter(o => o.payment_method === 'Efectivo').reduce((sum, o) => sum + o.total, 0);
      const salesTransfer = orders.filter(o => o.payment_method === 'Transferencia').reduce((sum, o) => sum + o.total, 0);
      const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
      const expected = (active.initial_cash + salesCash) - totalExpenses;
      
      resolve({
        cash_register_id: active.id,
        opened_at: active.opened_at,
        initial_cash: active.initial_cash,
        sales_cash: salesCash,
        sales_transfer: salesTransfer,
        total_expenses: totalExpenses,
        expected_cash: expected
      });
    }
    else if (endpoint === '/finance/cash-register/report' && method === 'GET') {
      const active = db.cash_registers.find(cr => cr.status === 'open');
      if (!active) {
        reject(new Error('No hay caja abierta para generar el reporte.'));
        return;
      }
      const orders = db.orders.filter(o => o.cash_register_id === active.id && o.status === 'completed');
      const expenses = db.expenses.filter(e => e.cash_register_id === active.id);
      
      const salesCash = orders.filter(o => o.payment_method === 'Efectivo').reduce((sum, o) => sum + o.total, 0);
      const salesTransfer = orders.filter(o => o.payment_method === 'Transferencia').reduce((sum, o) => sum + o.total, 0);
      const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
      const expected = (active.initial_cash + salesCash) - totalExpenses;

      // Calcular cantidades vendidas agrupadas por producto
      const itemMap = {};
      orders.forEach(o => {
        o.items.forEach(it => {
          if (!itemMap[it.product_name]) {
            itemMap[it.product_name] = { product_name: it.product_name, total_qty: 0, total_revenue: 0, category: 'Helados' };
          }
          itemMap[it.product_name].total_qty += it.quantity;
          itemMap[it.product_name].total_revenue += it.subtotal;
        });
      });
      const itemsSold = Object.values(itemMap).sort((a,b) => b.total_qty - a.total_qty);

      resolve({
        register: {
          id: active.id,
          opened_at: active.opened_at,
          opened_by: currentUser ? currentUser.username : 'root',
          initial_cash: active.initial_cash,
          sales_cash: salesCash,
          sales_transfer: salesTransfer,
          total_expenses: totalExpenses,
          expected_cash: expected
        },
        items_sold: itemsSold
      });
    }
    else if (endpoint === '/finance/cash-register/close' && method === 'POST') {
      const { actual_cash } = body;
      const activeIdx = db.cash_registers.findIndex(cr => cr.status === 'open');
      if (activeIdx === -1) {
        reject(new Error('No hay caja abierta para cerrar.'));
        return;
      }
      const active = db.cash_registers[activeIdx];
      const orders = db.orders.filter(o => o.cash_register_id === active.id && o.status === 'completed');
      const expenses = db.expenses.filter(e => e.cash_register_id === active.id);
      const salesCash = orders.filter(o => o.payment_method === 'Efectivo').reduce((sum, o) => sum + o.total, 0);
      const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
      
      const expected = (active.initial_cash + salesCash) - totalExpenses;
      const actual = parseFloat(actual_cash);
      const difference = actual - expected;

      db.cash_registers[activeIdx] = {
        ...active,
        closed_at: new Date().toISOString(),
        closed_by: currentUser ? currentUser.id : 1,
        expected_cash: expected,
        actual_cash: actual,
        difference,
        status: 'closed'
      };
      
      saveMockDB(db);
      resolve({
        message: 'Caja cerrada exitosamente.',
        closed_register: db.cash_registers[activeIdx]
      });
    }
    // Gastos
    else if (endpoint === '/finance/expenses' && method === 'GET') {
      const active = db.cash_registers.find(cr => cr.status === 'open');
      if (!active) { resolve([]); return; }
      const expenses = db.expenses.filter(e => e.cash_register_id === active.id);
      resolve(expenses);
    }
    else if (endpoint === '/finance/expenses' && method === 'POST') {
      const { concept, amount, date } = body;
      const activeIdx = db.cash_registers.findIndex(cr => cr.status === 'open');
      if (activeIdx === -1) {
        reject(new Error('Debe abrir la caja para registrar gastos.'));
        return;
      }
      const active = db.cash_registers[activeIdx];
      const newExpense = {
        id: db.expenses.length + 1,
        cash_register_id: active.id,
        concept,
        amount: parseFloat(amount),
        date,
        creator: currentUser ? currentUser.username : 'root',
        created_at: new Date().toISOString()
      };
      db.expenses.push(newExpense);
      
      // Actualizar en caliente el efectivo esperado de caja
      db.cash_registers[activeIdx].expected_cash = Math.max(0, db.cash_registers[activeIdx].expected_cash - parseFloat(amount));
      
      saveMockDB(db);
      resolve(newExpense);
    }
    // Ventas / Pedidos
    else if (endpoint === '/sales' && method === 'GET') {
      const active = db.cash_registers.find(cr => cr.status === 'open');
      if (!active) { resolve([]); return; }
      const orders = db.orders.filter(o => o.cash_register_id === active.id);
      resolve(orders);
    }
    else if (endpoint === '/sales' && method === 'POST') {
      const { payment_method, items, notes } = body;
      const activeIdx = db.cash_registers.findIndex(cr => cr.status === 'open');
      if (activeIdx === -1) {
        reject(new Error('La caja está cerrada. Abra la caja para vender.'));
        return;
      }
      const active = db.cash_registers[activeIdx];

      // Validar sabores e inventario
      for (const item of items) {
        if (item.selected_flavors && item.selected_flavors.length > 0) {
          for (const fId of item.selected_flavors) {
            const flavor = db.flavors.find(f => f.id === parseInt(fId));
            if (!flavor) {
              reject(new Error('Sabor inválido.')); return;
            }
            if (flavor.status === 'inactive') {
              reject(new Error(`Sabor "${flavor.name}" no está activo.`)); return;
            }
            const needed = 1 * item.quantity;
            if (flavor.stock_liters < needed) {
              reject(new Error(`Stock insuficiente de ${flavor.name}. Disponible: ${flavor.stock_liters.toFixed(0)} Uds`));
              return;
            }
          }
        }
      }

      // Procesar venta
      let total = 0;
      const mappedItems = items.map(item => {
        const prod = db.products.find(p => p.id === parseInt(item.product_id));
        const subtotal = item.unit_price * item.quantity;
        total += subtotal;

        // Descontar inventario de sabores (1 unidad por bola de helado)
        if (item.selected_flavors) {
          for (const fId of item.selected_flavors) {
            const fIdx = db.flavors.findIndex(f => f.id === parseInt(fId));
            if (fIdx !== -1) {
              db.flavors[fIdx].stock_liters = Math.max(0, db.flavors[fIdx].stock_liters - (1 * item.quantity));
            }
          }
        }

        return {
          product_name: prod ? prod.name : 'Producto',
          quantity: item.quantity,
          unit_price: item.unit_price,
          subtotal,
          flavors: item.selected_flavors ? item.selected_flavors.map(fId => {
            const f = db.flavors.find(fl => fl.id === parseInt(fId));
            return f ? f.name : '';
          }).filter(Boolean) : []
        };
      });

      const newOrder = {
        id: db.orders.length + 1,
        cash_register_id: active.id,
        cashier: currentUser ? currentUser.username : 'root',
        total,
        payment_method,
        created_at: new Date().toISOString(),
        items: mappedItems,
        status: 'completed',
        kds_status: 'pending',
        notes: notes || ''
      };

      db.orders.push(newOrder);

      // Incrementar efectivo en caja en caliente si corresponde
      if (payment_method === 'Efectivo') {
        db.cash_registers[activeIdx].expected_cash += total;
      }

      saveMockDB(db);
      resolve({ message: 'Venta registrada', orderId: newOrder.id, total });
    }
    // Comandas KDS
    else if (endpoint === '/kds/pending' && method === 'GET') {
      const active = db.cash_registers.find(cr => cr.status === 'open');
      if (!active) { resolve([]); return; }
      const pending = db.orders.filter(o => o.cash_register_id === active.id && o.kds_status === 'pending');
      resolve(pending);
    }
    else if (endpoint.startsWith('/kds/dispatch/') && method === 'POST') {
      const id = parseInt(endpoint.split('/')[3]);
      const oIdx = db.orders.findIndex(o => o.id === id);
      if (oIdx !== -1) {
        db.orders[oIdx].kds_status = 'completed_kds';
        saveMockDB(db);
        resolve({ message: 'Comanda despachada.' });
      } else {
        reject(new Error('Pedido no encontrado.'));
      }
    }
    else {
      reject(new Error('Endpoint simulado no encontrado.'));
    }
  });
}

// --- SISTEMA DE INICIO Y RUTAS (NAVIGATION) ---

document.addEventListener('DOMContentLoaded', () => {
  // Inicialización
  checkServerConnection().then(() => {
    initAppEvents();
    checkSession();
  });
});

function checkSession() {
  const token = sessionStorage.getItem('helarte_token');
  const user = sessionStorage.getItem('helarte_user');
  
  if (token && user) {
    currentToken = token;
    currentUser = JSON.parse(user);
    showAppScreen();
  } else {
    showLoginScreen();
  }
}

function showLoginScreen() {
  document.getElementById('login-screen').classList.add('active');
  document.getElementById('app-screen').classList.remove('active');
  
  // Autocompletar usuario si fue recordado
  const remembered = localStorage.getItem('remembered_username');
  if (remembered) {
    document.getElementById('login-username').value = remembered;
    document.getElementById('login-remember').checked = true;
  } else {
    document.getElementById('login-username').value = '';
    document.getElementById('login-remember').checked = false;
  }
  
  // Resetear visibilidad de contraseña por seguridad al volver a la pantalla de login
  document.getElementById('login-password').type = 'password';
  document.getElementById('login-show-password').checked = false;
}

function showAppScreen() {
  document.getElementById('login-screen').classList.remove('active');
  document.getElementById('app-screen').classList.add('active');
  
  // Establecer datos de usuario en cabecera
  document.getElementById('current-user-name').textContent = currentUser.fullName || currentUser.username;
  document.getElementById('current-user-role').textContent = `(${currentUser.role})`;
  
  // Ocultar tabs del menú lateral si no tiene permisos (RBAC)
  applyRbacMenuRestrictions();

  // Cargar estado de caja y vistas iniciales
  updateCashRegisterState().then(() => {
    loadCatalogTab();
    loadFinanceTab();
    loadAdminTab();
  });
}

// Restricciones de Menú Basadas en Roles (RBAC en cliente)
function applyRbacMenuRestrictions() {
  const role = currentUser.role;
  const navCatalog = document.getElementById('nav-catalog');
  const navFinance = document.getElementById('nav-finance');
  const navReports = document.getElementById('nav-reports');
  const navAdmin = document.getElementById('nav-admin');

  // Por defecto mostrar todo
  navCatalog.style.display = 'flex';
  navFinance.style.display = 'flex';
  navReports.style.display = 'flex';
  navAdmin.style.display = 'flex';

  if (role === 'Cajero') {
    // El cajero ve Ventas, Gastos y Cuadre, pero NO ve Administración de usuarios ni Reportes
    navReports.style.display = 'none';
    navAdmin.style.display = 'none';
  } else if (role === 'Empleado') {
    // El empleado simple solo ve el POS (Ventas), no ve catálogo, finanzas ni admin
    navCatalog.style.display = 'none';
    navFinance.style.display = 'none';
    navReports.style.display = 'none';
    navAdmin.style.display = 'none';
  }
}

// --- EVENTOS Y ROUTER INTERNO ---
function initAppEvents() {
  // Login Submit
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('login-username').value;
    const password = document.getElementById('login-password').value;
    const rememberMe = document.getElementById('login-remember').checked;
    const errorMsg = document.getElementById('login-error-msg');
    
    errorMsg.style.display = 'none';
    
    try {
      const data = await apiCall('/auth/login', 'POST', { username, password });
      currentToken = data.token;
      currentUser = data.user;
      
      sessionStorage.setItem('helarte_token', currentToken);
      sessionStorage.setItem('helarte_user', JSON.stringify(currentUser));
      
      if (rememberMe) {
        localStorage.setItem('remembered_username', username);
      } else {
        localStorage.removeItem('remembered_username');
      }
      
      showAppScreen();
      
      document.getElementById('login-password').value = '';
    } catch (err) {
      errorMsg.textContent = err.message;
      errorMsg.style.display = 'block';
    }
  });

  // Mostrar Contraseña Toggle
  document.getElementById('login-show-password').addEventListener('change', (e) => {
    const passwordField = document.getElementById('login-password');
    passwordField.type = e.target.checked ? 'text' : 'password';
  });

  // Logout Btn
  document.getElementById('logout-btn').addEventListener('click', () => {
    currentToken = null;
    currentUser = null;
    cart = [];
    sessionStorage.removeItem('helarte_token');
    sessionStorage.removeItem('helarte_user');
    showLoginScreen();
  });

  // Cambios de Pestaña Principal (Sidebar)
  const navLinks = document.querySelectorAll('.nav-link');
  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      
      // Quitar activos
      navLinks.forEach(l => l.classList.remove('active'));
      document.querySelectorAll('.view-section').forEach(sec => sec.classList.remove('active'));
      
      // Poner activo actual
      link.classList.add('active');
      const target = link.getAttribute('data-target');
      document.getElementById(target).classList.add('active');
      
      // Cargar información de la pestaña
      if (target === 'pos-view') {
        renderProductsPOS();
      } else if (target === 'comandas-view') {
        renderComandasView();
      } else if (target === 'catalog-view') {
        loadCatalogTab();
      } else if (target === 'finance-view') {
        loadFinanceTab();
      } else if (target === 'reports-view') {
        loadReportsTab();
      } else if (target === 'admin-view') {
        loadAdminTab();
      }
    });
  });

  // Cambios de Pestañas Secundarias (Catalogo CRUD)
  const catalogTabBtns = document.querySelectorAll('.catalog-tab-btn');
  catalogTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      catalogTabBtns.forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.catalog-tab-content').forEach(c => c.classList.remove('active'));
      
      btn.classList.add('active');
      const tabId = btn.getAttribute('data-tab');
      document.getElementById(tabId).classList.add('active');
    });
  });

  // Cambios de Pestañas Secundarias (Admin/RBAC)
  const adminTabBtns = document.querySelectorAll('.admin-tab-btn');
  adminTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      adminTabBtns.forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.admin-tab-content').forEach(c => c.classList.remove('active'));
      
      btn.classList.add('active');
      const tabId = btn.getAttribute('data-tab');
      document.getElementById(tabId).classList.add('active');
    });
  });

  // Buscador de Productos en POS
  document.getElementById('product-search').addEventListener('input', (e) => {
    renderProductsPOS(e.target.value);
  });

  // Vaciar Carrito
  document.getElementById('clear-cart-btn').addEventListener('click', () => {
    cart = [];
    updateCartUI();
  });

  // Procesar Venta / Checkout
  document.getElementById('checkout-btn').addEventListener('click', processCheckout);

  // --- CRUD: Sabores ---
  document.getElementById('flavor-form').addEventListener('submit', handleFlavorSubmit);
  document.getElementById('btn-cancel-flavor').addEventListener('click', resetFlavorForm);

  // --- CRUD: Productos ---
  document.getElementById('product-form').addEventListener('submit', handleProductSubmit);
  document.getElementById('btn-cancel-product').addEventListener('click', resetProductForm);

  // --- Finanzas: Abrir Caja ---
  document.getElementById('open-register-btn').addEventListener('click', openCashRegister);

  // --- Finanzas: Cerrar Caja ---
  document.getElementById('close-register-btn').addEventListener('click', closeCashRegister);

  // --- Finanzas: Registrar Gasto ---
  document.getElementById('expense-form').addEventListener('submit', handleExpenseSubmit);
  // Poner fecha de hoy por defecto en el input de gasto
  document.getElementById('expense-date').value = new Date().toISOString().split('T')[0];

  // --- Admin: Crear Rol ---
  document.getElementById('role-form').addEventListener('submit', handleRoleSubmit);

  // --- Admin: Crear Usuario ---
  document.getElementById('user-form').addEventListener('submit', handleUserSubmit);

  // --- Categorías (Filtros en POS) ---
  const catButtons = document.querySelectorAll('.btn-category');
  catButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      catButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategoryFilter = btn.getAttribute('data-category');
      renderProductsPOS();
    });
  });

  // --- Finanzas: Reporte de Ventas ---
  document.getElementById('generate-report-btn').addEventListener('click', showSalesReportModal);
  document.getElementById('modal-report-close-btn').addEventListener('click', closeSalesReportModal);
  document.getElementById('modal-report-close-btn-2').addEventListener('click', closeSalesReportModal);

  // --- Roles Admin CRUD Extra ---
  document.getElementById('btn-cancel-role').addEventListener('click', resetRoleForm);

  // --- Confirmación de Pedido Modal ---
  document.getElementById('confirm-modal-close-btn').addEventListener('click', closeOrderConfirmModal);
  document.getElementById('confirm-cancel-btn').addEventListener('click', closeOrderConfirmModal);
  document.getElementById('confirm-submit-btn').addEventListener('click', confirmAndSubmitCheckout);

  // --- Reportes PDF Print ---
  document.getElementById('print-daily-pdf-btn').addEventListener('click', () => {
    document.body.classList.add('print-report-mode');
    document.body.classList.remove('print-ticket-mode');
    window.print();
  });

  // --- Ticket Impresión ---
  document.getElementById('modal-report-print-btn').addEventListener('click', () => {
    document.body.classList.add('print-ticket-mode');
    document.body.classList.remove('print-report-mode');
    window.print();
  });

  // Limpiar clases de impresión al finalizar
  window.onafterprint = () => {
    document.body.classList.remove('print-report-mode', 'print-ticket-mode');
  };

  // --- Modales ---
  document.getElementById('modal-close-btn').addEventListener('click', closeFlavorModal);
  document.getElementById('modal-cancel-btn').addEventListener('click', closeFlavorModal);
  document.getElementById('modal-confirm-btn').addEventListener('click', confirmFlavorModalSelection);

  // Controlar restricción de sabores para Cafetería y Bebidas en creación/edición
  document.getElementById('product-category').addEventListener('change', (e) => {
    const countInput = document.getElementById('product-flavors-count');
    if (e.target.value === 'Cafetería' || e.target.value === 'Bebidas') {
      countInput.value = '0';
      countInput.disabled = true;
    } else {
      countInput.disabled = false;
    }
  });
}


// =========================================================================
// MÓDULO 4: POS / TOMA DE PEDIDOS (LÓGICA DEL CARRITO)
// =========================================================================

let productsList = [];
let flavorsList = [];

// Obtener y Renderizar Productos del POS
async function renderProductsPOS(filterText = '') {
  const grid = document.getElementById('pos-products-grid');
  grid.innerHTML = '<p class="loading">Cargando catálogo...</p>';
  
  try {
    productsList = await apiCall('/products');
    flavorsList = await apiCall('/flavors');
    
    grid.innerHTML = '';
    
    // Aplicar filtros de categoría y de texto
    let filtered = productsList;
    if (activeCategoryFilter !== 'Todos') {
      filtered = filtered.filter(p => p.category === activeCategoryFilter);
    }
    filtered = filtered.filter(p => p.name.toLowerCase().includes(filterText.toLowerCase()));
    
    if (filtered.length === 0) {
      grid.innerHTML = '<p class="empty-msg">No se encontraron productos.</p>';
      return;
    }

    filtered.forEach(p => {
      const card = document.createElement('div');
      card.className = 'product-card';
      
      // Elegir ícono basándose en el tipo definido en base de datos
      let emoji = '🍦';
      if (p.icon_type === 'bebida') emoji = '🥤';
      else if (p.icon_type === 'desayuno') emoji = '🥞';
      else if (p.icon_type === 'helado') emoji = '🍨';
      
      card.innerHTML = `
        <span class="prod-icon">${emoji}</span>
        <span class="prod-name">${p.name}</span>
        <span class="prod-price">$${p.price.toFixed(2)}</span>
        <span class="prod-badge">${p.required_flavors > 0 ? `${p.required_flavors} Sabores` : 'Directo'}</span>
      `;
      
      card.addEventListener('click', () => handleProductSelectionInPOS(p));
      grid.appendChild(card);
    });

  } catch (err) {
    grid.innerHTML = `<p class="error-msg">Error al cargar productos: ${err.message}</p>`;
  }
}

// Acción al clickear un producto en el POS
function handleProductSelectionInPOS(product) {
  // Validar si la caja está abierta
  if (!activeRegister) {
    alert('⚠️ ATENCIÓN: La caja está cerrada. Debes abrir la caja en el módulo de Finanzas para poder realizar ventas.');
    return;
  }

  if (product.category === 'Cafetería' || product.category === 'Bebidas') {
    // Forzar sin sabores para cafetería y bebidas
    addToCart(product, []);
  } else if (product.required_flavors > 0) {
    // Abrir Modal de Sabores
    openFlavorModal(product);
  } else {
    // Agregar directo al carrito sin sabores
    addToCart(product, []);
  }
}

// Abrir Modal de Sabores
function openFlavorModal(product) {
  currentSelectedProductForModal = product;
  
  // Renderizar selects de sabores según la cantidad requerida
  const container = document.getElementById('modal-flavors-selectors');
  container.innerHTML = '';
  
  document.getElementById('modal-product-title').textContent = product.name;
  document.getElementById('modal-product-desc').textContent = `Selecciona exactamente los ${product.required_flavors} sabores requeridos:`;
  
  // Filtrar solo sabores activos
  const activeFlavors = flavorsList.filter(f => f.status === 'active' && f.stock_liters > 0);
  
  if (activeFlavors.length === 0) {
    container.innerHTML = '<p class="error-msg">No hay sabores activos o con stock disponible en el inventario.</p>';
    document.getElementById('modal-confirm-btn').disabled = true;
  } else {
    document.getElementById('modal-confirm-btn').disabled = false;
    
    for (let i = 0; i < product.required_flavors; i++) {
      const group = document.createElement('div');
      group.className = 'form-group modal-flavor-group';
      
      let optionsHtml = activeFlavors.map(f => `
        <option value="${f.id}">
          ${f.name} (Stock: ${f.stock_liters.toFixed(0)} Uds)
        </option>
      `).join('');
      
      group.innerHTML = `
        <label>Bola de Helado #${i + 1}</label>
        <select class="modal-flavor-select" required>
          ${optionsHtml}
        </select>
      `;
      container.appendChild(group);
    }
  }

  document.getElementById('flavor-select-modal').classList.add('active');
}

// Cerrar Modal
function closeFlavorModal() {
  document.getElementById('flavor-select-modal').classList.remove('active');
  currentSelectedProductForModal = null;
}

// Confirmar sabores y añadir al carro
function confirmFlavorModalSelection() {
  const selects = document.querySelectorAll('.modal-flavor-select');
  const selectedFlavorsIds = [];
  const selectedFlavorsNames = [];

  selects.forEach(select => {
    const fId = parseInt(select.value);
    selectedFlavorsIds.push(fId);
    
    const flavor = flavorsList.find(f => f.id === fId);
    if (flavor) selectedFlavorsNames.push(flavor.name);
  });

  addToCart(currentSelectedProductForModal, selectedFlavorsIds, selectedFlavorsNames);
  closeFlavorModal();
}

// Agregar al Carrito
function addToCart(product, selectedFlavorsIds, selectedFlavorsNames = []) {
  // Comprobar si ya existe el mismo producto con la misma combinación de sabores en el carro
  const sameItemIndex = cart.findIndex(item => {
    if (item.product_id !== product.id) return false;
    if (item.selected_flavors.length !== selectedFlavorsIds.length) return false;
    // Comprobar que los IDs de sabores coincidan
    return item.selected_flavors.every((fid, index) => fid === selectedFlavorsIds[index]);
  });

  if (sameItemIndex !== -1) {
    cart[sameItemIndex].quantity += 1;
  } else {
    cart.push({
      product_id: product.id,
      name: product.name,
      price: product.price,
      quantity: 1,
      selected_flavors: selectedFlavorsIds,
      flavors_names: selectedFlavorsNames
    });
  }

  updateCartUI();
}

// Actualizar UI del Carrito
function updateCartUI() {
  const listContainer = document.getElementById('cart-items-list');
  const cartSubtotal = document.getElementById('cart-subtotal');
  const cartTotal = document.getElementById('cart-total');
  const checkoutBtn = document.getElementById('checkout-btn');

  if (cart.length === 0) {
    listContainer.innerHTML = `
      <div class="empty-cart-msg">
        <span>🛒</span>
        <p>El pedido está vacío</p>
        <p class="sub">Haz clic en un producto para agregarlo</p>
      </div>
    `;
    cartSubtotal.textContent = '$0.00';
    cartTotal.textContent = '$0.00';
    checkoutBtn.textContent = 'Procesar Venta ($0.00)';
    checkoutBtn.disabled = true;
    return;
  }

  listContainer.innerHTML = '';
  let subtotal = 0;

  cart.forEach((item, index) => {
    const itemTotal = item.price * item.quantity;
    subtotal += itemTotal;

    const div = document.createElement('div');
    div.className = 'cart-item';
    
    let flavorsText = '';
    if (item.flavors_names && item.flavors_names.length > 0) {
      flavorsText = `<span class="cart-item-flavors">Sabores: ${item.flavors_names.join(', ')}</span>`;
    }

    div.innerHTML = `
      <div class="cart-item-details">
        <span class="cart-item-name">${item.name}</span>
        ${flavorsText}
        <div class="cart-item-meta">
          <span class="cart-item-qty">${item.quantity}x</span>
          <span class="cart-item-price">$${item.price.toFixed(2)}</span>
        </div>
      </div>
      <div class="cart-item-actions">
        <button class="btn-qty decrease" data-index="${index}">-</button>
        <button class="btn-qty increase" data-index="${index}">+</button>
        <button class="btn-remove-item" data-index="${index}">&times;</button>
      </div>
    `;

    listContainer.appendChild(div);
  });

  cartSubtotal.textContent = `$${subtotal.toFixed(2)}`;
  cartTotal.textContent = `$${subtotal.toFixed(2)}`;
  checkoutBtn.textContent = `Procesar Venta ($${subtotal.toFixed(2)})`;
  checkoutBtn.disabled = false;

  // Escuchar eventos de botones del carro
  listContainer.querySelectorAll('.btn-qty.decrease').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.target.getAttribute('data-index'));
      if (cart[idx].quantity > 1) {
        cart[idx].quantity -= 1;
      } else {
        cart.splice(idx, 1);
      }
      updateCartUI();
    });
  });

  listContainer.querySelectorAll('.btn-qty.increase').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.target.getAttribute('data-index'));
      cart[idx].quantity += 1;
      updateCartUI();
    });
  });

  listContainer.querySelectorAll('.btn-remove-item').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.target.getAttribute('data-index'));
      cart.splice(idx, 1);
      updateCartUI();
    });
  });
}

// Finalizar Compra - Mostrar pantalla de Confirmación primero
async function processCheckout() {
  if (cart.length === 0) return;

  const paymentMethod = document.querySelector('input[name="payment_method"]:checked').value;
  let subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  // Cargar ítems en el modal de confirmación
  const listContainer = document.getElementById('confirm-order-items-list');
  listContainer.innerHTML = '';

  cart.forEach(item => {
    const div = document.createElement('div');
    div.className = 'confirm-item-row';
    let flavorsText = '';
    if (item.flavors_names && item.flavors_names.length > 0) {
      flavorsText = `<span class="confirm-item-flavors">Sabores: ${item.flavors_names.join(', ')}</span>`;
    }
    div.innerHTML = `
      <div class="confirm-item-info">
        <span class="confirm-item-name">${item.quantity}x ${item.name}</span>
        ${flavorsText}
      </div>
      <span class="confirm-item-price">$${(item.price * item.quantity).toFixed(2)}</span>
    `;
    listContainer.appendChild(div);
  });

  // Cargar observaciones
  const notes = document.getElementById('cart-notes').value.trim();
  document.getElementById('confirm-order-notes').textContent = notes || 'Ninguna';

  // Cargar método de pago y total
  document.getElementById('confirm-payment-method').textContent = paymentMethod;
  document.getElementById('confirm-total-amount').textContent = `$${subtotal.toFixed(2)}`;

  // Abrir Modal
  document.getElementById('order-confirm-modal').classList.add('active');
}

function closeOrderConfirmModal() {
  document.getElementById('order-confirm-modal').classList.remove('active');
}

// Acción final de Cobrar confirmada
async function confirmAndSubmitCheckout() {
  closeOrderConfirmModal();
  const paymentMethod = document.getElementById('confirm-payment-method').textContent;
  const notes = document.getElementById('confirm-order-notes').textContent;
  
  const items = cart.map(item => ({
    product_id: item.product_id,
    quantity: item.quantity,
    unit_price: item.price,
    selected_flavors: item.selected_flavors
  }));

  try {
    const response = await apiCall('/sales', 'POST', {
      payment_method: paymentMethod,
      items: items,
      notes: notes === 'Ninguna' ? '' : notes
    });

    playChimeSound(); // Notificación sonora instantánea de nueva venta
    showToast('pedido nuevo'); // Notificación visual de nueva venta

    // Limpiar campos del carrito y notas
    cart = [];
    document.getElementById('cart-notes').value = '';
    updateCartUI();
    renderProductsPOS();
    updateCashRegisterState();

    // Actualizar Finanzas, Reportes y Comandas en caliente
    loadFinanceTab();
    if (document.getElementById('reports-view').classList.contains('active')) {
      loadReportsTab();
    }
    if (document.getElementById('comandas-view').classList.contains('active')) {
      renderComandasView();
    }

  } catch (err) {
    alert(`❌ Error al procesar venta: ${err.message}`);
  }
}


// =========================================================================
// MÓDULO 3: CRUD DE INVENTARIO (SABORES Y PRODUCTOS)
// =========================================================================

// Carga Inicial del Catálogo
async function loadCatalogTab() {
  renderFlavorsTable();
  renderProductsTable();
}

// --- CRUD: Sabores ---
async function renderFlavorsTable() {
  const tbody = document.getElementById('flavors-table-body');
  tbody.innerHTML = '<tr><td colspan="4">Cargando sabores...</td></tr>';

  try {
    const flavors = await apiCall('/flavors');
    tbody.innerHTML = '';

    flavors.forEach(f => {
      const tr = document.createElement('tr');
      const roundedStock = parseFloat(f.stock_liters).toFixed(0);
      
      tr.innerHTML = `
        <td><strong>${f.name}</strong></td>
        <td>${roundedStock} Unidades</td>
        <td><span class="badge-status ${f.status}">${f.status === 'active' ? 'Activo' : 'Inactivo'}</span></td>
        <td>
          <div class="table-actions">
            <button class="btn-table-action edit" data-id="${f.id}">✏️</button>
            <button class="btn-table-action delete" data-id="${f.id}">🗑️</button>
          </div>
        </td>
      `;
      
      // Evento Editar Sabor
      tr.querySelector('.btn-table-action.edit').addEventListener('click', () => {
        document.getElementById('flavor-id').value = f.id;
        document.getElementById('flavor-name').value = f.name;
        document.getElementById('flavor-stock').value = f.stock_liters;
        document.getElementById('flavor-status').value = f.status;
        
        document.getElementById('flavor-form-title').textContent = 'Editar Sabor';
        document.getElementById('flavor-status-group').style.display = 'block';
        document.getElementById('btn-cancel-flavor').style.display = 'inline-block';
      });

      // Evento Eliminar Sabor
      tr.querySelector('.btn-table-action.delete').addEventListener('click', async () => {
        if (confirm(`¿Estás seguro de eliminar el sabor "${f.name}" del catálogo?`)) {
          try {
            await apiCall(`/flavors/${f.id}`, 'DELETE');
            renderFlavorsTable();
          } catch (err) {
            alert(err.message);
          }
        }
      });

      tbody.appendChild(tr);
    });

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" class="error-text">Error: ${err.message}</td></tr>`;
  }
}

async function handleFlavorSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('flavor-id').value;
  const name = document.getElementById('flavor-name').value;
  const stock = document.getElementById('flavor-stock').value;
  const status = document.getElementById('flavor-status').value;

  const payload = { name, stock_liters: parseFloat(stock), status };

  try {
    if (id) {
      // Editar
      await apiCall(`/flavors/${id}`, 'PUT', payload);
    } else {
      // Crear
      await apiCall('/flavors', 'POST', payload);
    }
    resetFlavorForm();
    renderFlavorsTable();
    
    // Refrescar POS y reportes en caliente
    renderProductsPOS();
    if (document.getElementById('reports-view').classList.contains('active')) {
      loadReportsTab();
    }
  } catch (err) {
    alert(err.message);
  }
}

function resetFlavorForm() {
  document.getElementById('flavor-id').value = '';
  document.getElementById('flavor-name').value = '';
  document.getElementById('flavor-stock').value = '10.0';
  document.getElementById('flavor-status').value = 'active';
  
  document.getElementById('flavor-form-title').textContent = 'Registrar Sabor';
  document.getElementById('flavor-status-group').style.display = 'none';
  document.getElementById('btn-cancel-flavor').style.display = 'none';
}

// --- CRUD: Productos ---
async function renderProductsTable() {
  const tbody = document.getElementById('products-table-body');
  tbody.innerHTML = '<tr><td colspan="4">Cargando productos...</td></tr>';

  try {
    const products = await apiCall('/products');
    tbody.innerHTML = '';

    products.forEach(p => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${p.name}</strong></td>
        <td>$${p.price.toFixed(2)}</td>
        <td>${p.required_flavors > 0 ? `${p.required_flavors} Sabores` : 'Ninguno (Directo)'}</td>
        <td>
          <div class="table-actions">
            <button class="btn-table-action edit" data-id="${p.id}">✏️</button>
            <button class="btn-table-action delete" data-id="${p.id}">🗑️</button>
          </div>
        </td>
      `;

      // Evento Editar Producto
      tr.querySelector('.btn-table-action.edit').addEventListener('click', () => {
        document.getElementById('product-id').value = p.id;
        document.getElementById('product-name').value = p.name;
        document.getElementById('product-price').value = p.price;
        document.getElementById('product-flavors-count').value = p.required_flavors;
        document.getElementById('product-category').value = p.category || 'Helados';
        document.getElementById('product-icon-type').value = p.icon_type || 'helado';
        
        // Deshabilitar selector de sabores si pertenece a Cafetería o Bebidas
        const countInput = document.getElementById('product-flavors-count');
        if (p.category === 'Cafetería' || p.category === 'Bebidas') {
          countInput.value = '0';
          countInput.disabled = true;
        } else {
          countInput.disabled = false;
        }

        document.getElementById('product-form-title').textContent = 'Editar Producto';
        document.getElementById('btn-cancel-product').style.display = 'inline-block';
      });

      // Evento Eliminar Producto
      tr.querySelector('.btn-table-action.delete').addEventListener('click', async () => {
        if (confirm(`¿Estás seguro de eliminar el producto "${p.name}"?`)) {
          try {
            await apiCall(`/products/${p.id}`, 'DELETE');
            renderProductsTable();
          } catch (err) {
            alert(err.message);
          }
        }
      });

      tbody.appendChild(tr);
    });

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" class="error-text">Error: ${err.message}</td></tr>`;
  }
}

async function handleProductSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('product-id').value;
  const name = document.getElementById('product-name').value;
  const price = document.getElementById('product-price').value;
  let flavors_count = document.getElementById('product-flavors-count').value;
  const category = document.getElementById('product-category').value;
  const icon_type = document.getElementById('product-icon-type').value;

  if (category === 'Cafetería' || category === 'Bebidas') {
    flavors_count = 0;
  }

  const payload = { 
    name, 
    price: parseFloat(price), 
    required_flavors: parseInt(flavors_count),
    category,
    icon_type
  };

  try {
    if (id) {
      await apiCall(`/products/${id}`, 'PUT', payload);
    } else {
      await apiCall('/products', 'POST', payload);
    }
    resetProductForm();
    renderProductsTable();
    
    // Refrescar POS y reportes en caliente
    renderProductsPOS();
    if (document.getElementById('reports-view').classList.contains('active')) {
      loadReportsTab();
    }
  } catch (err) {
    alert(err.message);
  }
}

function resetProductForm() {
  document.getElementById('product-id').value = '';
  document.getElementById('product-name').value = '';
  document.getElementById('product-price').value = '';
  document.getElementById('product-flavors-count').value = '0';
  document.getElementById('product-flavors-count').disabled = false;
  document.getElementById('product-category').value = 'Helados';
  document.getElementById('product-icon-type').value = 'helado';
  
  document.getElementById('product-form-title').textContent = 'Registrar Producto';
  document.getElementById('btn-cancel-product').style.display = 'none';
}


// =========================================================================
// MÓDULO 5: FINANZAS (CAJA, HISTORIAL Y GASTOS)
// =========================================================================

// Cargar datos de la pestaña de Finanzas
async function loadFinanceTab() {
  await updateCashRegisterState();
  if (activeRegister) {
    renderCuadreCaja();
    renderExpensesTable();
    renderSalesHistoryTable();
  }
}

// Verificar y Actualizar el Estado de Turno de Caja Abierto
async function updateCashRegisterState() {
  const badge = document.getElementById('register-status-badge');
  const closedState = document.getElementById('register-closed-state');
  const openState = document.getElementById('register-open-state');
  const orderCounterItem = document.getElementById('order-counter-item');
  const headerOrderCount = document.getElementById('header-order-count');
  
  try {
    activeRegister = await apiCall('/finance/cash-register/active');
    
    if (activeRegister) {
      badge.textContent = 'Abierta';
      badge.className = 'value badge open';
      closedState.classList.remove('active');
      openState.classList.add('active');
      if (orderCounterItem && headerOrderCount) {
        orderCounterItem.style.display = 'flex';
        headerOrderCount.textContent = activeRegister.order_count || 0;
      }
    } else {
      badge.textContent = 'Cerrada';
      badge.className = 'value badge closed';
      closedState.classList.add('active');
      openState.classList.remove('active');
      if (orderCounterItem && headerOrderCount) {
        orderCounterItem.style.display = 'none';
        headerOrderCount.textContent = '0';
      }
    }
  } catch (err) {
    console.error('Error al consultar caja activa:', err);
  }
}

// Abrir Caja
async function openCashRegister() {
  const initialCashInput = document.getElementById('initial-cash-input');
  const initialCashValue = initialCashInput.value.trim();
  
  if (initialCashValue === '') {
    alert('❌ Por favor, ingrese el monto inicial de caja.');
    return;
  }
  
  const initialCash = parseFloat(initialCashValue);
  if (isNaN(initialCash) || initialCash < 0) {
    alert('❌ Por favor, ingrese un monto inicial de caja válido.');
    return;
  }
  
  try {
    await apiCall('/finance/cash-register/open', 'POST', { initial_cash: initialCash });
    alert('✅ Caja abierta con éxito. ¡Turno Iniciado!');
    initialCashInput.value = ''; // Limpiar el input
    loadFinanceTab();
  } catch (err) {
    alert(`❌ Error al abrir caja: ${err.message}`);
  }
}

// Renderizar el Resumen consolidado (Cuadre de caja)
async function renderCuadreCaja() {
  try {
    const summary = await apiCall('/finance/cash-register/summary');
    
    document.getElementById('metric-sales-cash').textContent = `$${summary.sales_cash.toFixed(2)}`;
    document.getElementById('metric-sales-transfer').textContent = `$${summary.sales_transfer.toFixed(2)}`;
    document.getElementById('metric-expenses-total').textContent = `$${summary.total_expenses.toFixed(2)}`;
    document.getElementById('metric-expected-cash').textContent = `$${summary.expected_cash.toFixed(2)}`;
    
    // Auto rellenar el input de efectivo real con el esperado para agilidad del cajero
    document.getElementById('actual-cash-input').placeholder = `Ej. ${summary.expected_cash.toFixed(2)}`;

  } catch (err) {
    console.error('Error al cargar consolidado de caja:', err);
  }
}

// Registrar Gasto
async function handleExpenseSubmit(e) {
  e.preventDefault();
  const concept = document.getElementById('expense-concept').value;
  const amount = parseFloat(document.getElementById('expense-amount').value);
  const date = document.getElementById('expense-date').value;

  try {
    await apiCall('/finance/expenses', 'POST', { concept, amount, date });
    alert('✅ Gasto registrado y deducido de caja con éxito.');
    
    // Limpiar form
    document.getElementById('expense-concept').value = '';
    document.getElementById('expense-amount').value = '';
    
    // Recargar pestaña
    loadFinanceTab();
  } catch (err) {
    alert(`❌ Error: ${err.message}`);
  }
}

// Renderizar Tabla de Gastos
async function renderExpensesTable() {
  const tbody = document.getElementById('expenses-table-body');
  tbody.innerHTML = '<tr><td colspan="4">Cargando gastos...</td></tr>';
  
  try {
    const expenses = await apiCall('/finance/expenses');
    tbody.innerHTML = '';
    
    if (expenses.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4">No se han registrado gastos en este turno.</td></tr>';
      return;
    }

    expenses.forEach(e => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${e.concept}</td>
        <td class="error-text">-$${parseFloat(e.amount).toFixed(2)}</td>
        <td>${e.date}</td>
        <td><small>👤 ${e.creator || 'Cajero'}</small></td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4">Error: ${err.message}</td></tr>`;
  }
}

// Renderizar Historial de Ventas del Turno
async function renderSalesHistoryTable() {
  const tbody = document.getElementById('sales-table-body');
  tbody.innerHTML = '<tr><td colspan="6">Cargando ventas...</td></tr>';

  try {
    const sales = await apiCall('/sales');
    tbody.innerHTML = '';

    if (sales.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6">No se registran ventas en este turno aún.</td></tr>';
      return;
    }

    sales.forEach(sale => {
      const tr = document.createElement('tr');
      
      // Formatear detalle de items y sabores
      let detailsHtml = '<div class="history-item-details">';
      sale.items.forEach(item => {
        let flavorsText = '';
        if (item.flavors && item.flavors.length > 0) {
          flavorsText = ` <small class="text-muted">(${item.flavors.join(', ')})</small>`;
        }
        detailsHtml += `
          <div class="history-item-line">
            <strong>${item.quantity}x</strong> ${item.product_name}${flavorsText} - $${(item.unit_price * item.quantity).toFixed(2)}
          </div>
        `;
      });
      if (sale.notes) {
        detailsHtml += `
          <div class="history-item-notes" style="margin-top: 6px; font-size: 11px; color: var(--primary-dark); font-style: italic;">
            <strong>Nota:</strong> ${sale.notes}
          </div>
        `;
      }
      detailsHtml += '</div>';

      const saleTime = new Date(sale.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      tr.innerHTML = `
        <td><strong>#Ped-${String(sale.id).padStart(3, '0')}</strong></td>
        <td>${saleTime}</td>
        <td>👤 ${sale.cashier || 'Cajero'}</td>
        <td>${detailsHtml}</td>
        <td><span class="badge ${sale.payment_method === 'Efectivo' ? 'open' : 'closed'}">${sale.payment_method}</span></td>
        <td><strong>$${parseFloat(sale.total).toFixed(2)}</strong></td>
      `;
      tbody.appendChild(tr);
    });

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6">Error: ${err.message}</td></tr>`;
  }
}

// Cerrar Caja / Turno
async function closeCashRegister() {
  const actualCashInput = document.getElementById('actual-cash-input').value;
  if (actualCashInput === '') {
    alert('Por favor, ingresa la cantidad de efectivo físico contado en caja.');
    return;
  }
  
  const actualCash = parseFloat(actualCashInput);

  if (confirm('¿Estás seguro de cerrar el turno? Ya no podrás agregar más ventas a este registro.')) {
    try {
      const response = await apiCall('/finance/cash-register/close', 'POST', { actual_cash: actualCash });
      
      const cr = response.closed_register;
      const balanceType = cr.difference >= 0 ? 'SOBRANTE' : 'FALTANTE';
      const colorText = cr.difference >= 0 ? '🟢' : '🔴';
      
      alert(`✅ Caja Cerrada con éxito.\n\n` + 
            `Efectivo Esperado: $${cr.expected_cash.toFixed(2)}\n` +
            `Efectivo Contado: $${cr.actual_cash.toFixed(2)}\n` +
            `${colorText} Diferencia (${balanceType}): $${cr.difference.toFixed(2)}`);
      
      document.getElementById('actual-cash-input').value = '';
      loadFinanceTab();
    } catch (err) {
      alert(`❌ Error al cerrar caja: ${err.message}`);
    }
  }
}


// =========================================================================
// MÓDULO 2: ADMINISTRACIÓN Y ROLES (RBAC)
// =========================================================================

// Carga Inicial del Panel Administrativo
async function loadAdminTab() {
  renderUsersTable();
  renderRolesTable();
  loadRolesDropdownAndCheckboxes();
}

// Renderizar Tabla de Usuarios
async function renderUsersTable() {
  const tbody = document.getElementById('users-table-body');
  tbody.innerHTML = '<tr><td colspan="5">Cargando usuarios...</td></tr>';

  try {
    const users = await apiCall('/auth/users');
    tbody.innerHTML = '';

    const filteredUsers = users.filter(u => u.username !== 'root');

    filteredUsers.forEach(u => {
      const tr = document.createElement('tr');
      const registerDate = new Date(u.created_at).toLocaleDateString();
      tr.innerHTML = `
        <td>${u.id}</td>
        <td><strong>${u.full_name || '-'}</strong></td>
        <td><code>${u.username}</code></td>
        <td><span class="permission-pill">${u.role_name}</span></td>
        <td>${registerDate}</td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5">Error: ${err.message}</td></tr>`;
  }
}

// Renderizar Tabla de Roles
async function renderRolesTable() {
  const tbody = document.getElementById('roles-table-body');
  tbody.innerHTML = '<tr><td colspan="4">Cargando roles...</td></tr>';

  try {
    const roles = await apiCall('/auth/roles');
    tbody.innerHTML = '';

    const filteredRoles = roles.filter(r => r.name !== 'root');

    filteredRoles.forEach(r => {
      const tr = document.createElement('tr');
      
      let permissionsPills = '';
      if (r.permissions && r.permissions.length > 0) {
        permissionsPills = r.permissions.map(pName => `
          <span class="permission-pill">${pName}</span>
        `).join('');
      } else {
        permissionsPills = '<small class="text-muted">Ninguno</small>';
      }

      // Deshabilitar botón de eliminar para roles base
      let deleteBtnHtml = '';
      if (r.id === 1 || r.id === 2 || r.id === 3 || r.id === 4) {
        deleteBtnHtml = `<span style="font-size:11px; color:var(--text-muted);">Base (Fijo)</span>`;
      } else {
        deleteBtnHtml = `<button class="btn-table-action delete" data-id="${r.id}">🗑️</button>`;
      }

      tr.innerHTML = `
        <td><strong>${r.name}</strong></td>
        <td><small>${r.description || 'Sin descripción'}</small></td>
        <td>${permissionsPills}</td>
        <td>
          <div class="table-actions">
            <button class="btn-table-action edit" data-id="${r.id}">✏️</button>
            ${deleteBtnHtml}
          </div>
        </td>
      `;

      // Evento Editar Rol
      tr.querySelector('.btn-table-action.edit').addEventListener('click', () => {
        document.getElementById('role-id').value = r.id;
        document.getElementById('role-name').value = r.name;
        document.getElementById('role-description').value = r.description || '';
        
        // Marcar checkboxes de permisos correspondientes
        const checkboxes = document.querySelectorAll('input[name="permissions"]');
        checkboxes.forEach(cb => {
          cb.checked = r.permissions && r.permissions.includes(cb.value);
        });

        document.getElementById('role-form-title').textContent = 'Editar Rol';
        document.getElementById('btn-cancel-role').style.display = 'inline-block';
      });

      // Evento Eliminar Rol
      if (r.id > 4) {
        tr.querySelector('.btn-table-action.delete').addEventListener('click', async () => {
          if (confirm(`¿Estás seguro de eliminar el rol "${r.name}"?`)) {
            try {
              await apiCall(`/auth/roles/${r.id}`, 'DELETE');
              loadAdminTab();
            } catch (err) {
              alert(err.message);
            }
          }
        });
      }

      tbody.appendChild(tr);
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4">Error: ${err.message}</td></tr>`;
  }
}

// Cargar Dinámicamente Selectores y Checkboxes de Permisos
async function loadRolesDropdownAndCheckboxes() {
  const select = document.getElementById('user-role-select');
  const checkboxContainer = document.getElementById('permissions-checkboxes');
  
  select.innerHTML = '<option value="">Cargando roles...</option>';
  checkboxContainer.innerHTML = 'Cargando permisos...';

  try {
    const roles = await apiCall('/auth/roles');
    const permissions = await apiCall('/auth/permissions');
    
    const filteredRoles = roles.filter(r => r.name !== 'root');
    
    // Llenar select de usuarios
    select.innerHTML = '<option value="" disabled selected>Selecciona un rol</option>';
    filteredRoles.forEach(r => {
      select.innerHTML += `<option value="${r.id}">${r.name}</option>`;
    });

    // Llenar checkboxes de permisos
    checkboxContainer.innerHTML = '';
    permissions.forEach(p => {
      const label = document.createElement('label');
      label.className = 'checkbox-label';
      label.innerHTML = `
        <input type="checkbox" name="permissions" value="${p.name}">
        <span><strong>${p.name}</strong> - <small class="text-muted">${p.description}</small></span>
      `;
      checkboxContainer.appendChild(label);
    });

  } catch (err) {
    console.error('Error al inicializar elementos de formularios admin:', err);
  }
}

// Crear o Modificar Rol (Submit)
async function handleRoleSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('role-id').value;
  const name = document.getElementById('role-name').value;
  const description = document.getElementById('role-description').value;
  
  const checkedBoxes = document.querySelectorAll('input[name="permissions"]:checked');
  const permissionsSelected = Array.from(checkedBoxes).map(cb => cb.value);

  const payload = {
    name,
    description,
    permissions: permissionsSelected
  };

  try {
    if (id) {
      await apiCall(`/auth/roles/${id}`, 'PUT', payload);
      alert(`✅ Rol "${name}" modificado exitosamente.`);
    } else {
      await apiCall('/auth/roles', 'POST', payload);
      alert(`✅ Rol "${name}" creado exitosamente.`);
    }
    resetRoleForm();
    loadAdminTab();
  } catch (err) {
    alert(`❌ Error al guardar rol: ${err.message}`);
  }
}

function resetRoleForm() {
  document.getElementById('role-id').value = '';
  document.getElementById('role-name').value = '';
  document.getElementById('role-description').value = '';
  document.querySelectorAll('input[name="permissions"]').forEach(cb => cb.checked = false);
  
  document.getElementById('role-form-title').textContent = 'Crear Nuevo Rol';
  document.getElementById('btn-cancel-role').style.display = 'none';
}

// Crear Usuario (Submit)
async function handleUserSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('user-username').value;
  const fullname = document.getElementById('user-fullname').value;
  const password = document.getElementById('user-password').value;
  const role_id = document.getElementById('user-role-select').value;

  try {
    await apiCall('/auth/users', 'POST', {
      username,
      password,
      role_id: parseInt(role_id),
      full_name: fullname
    });
    alert(`✅ Usuario "${username}" creado exitosamente.`);
    
    // Limpiar form
    document.getElementById('user-username').value = '';
    document.getElementById('user-fullname').value = '';
    document.getElementById('user-password').value = '';
    document.getElementById('user-role-select').value = '';
    
    loadAdminTab();
  } catch (err) {
    alert(`❌ Error al crear usuario: ${err.message}`);
  }
}

// --- CARGAR PESTAÑA DE REPORTES Y PODIO ---
async function loadReportsTab() {
  const tbody = document.getElementById('reports-products-table-body');
  tbody.innerHTML = '<tr><td colspan="4">Cargando reporte de ventas...</td></tr>';
  
  try {
    const reportData = await apiCall('/finance/cash-register/report');
    const r = reportData.register;
    const items = reportData.items_sold;

    // Rellenar tarjetas de métricas
    document.getElementById('rep-sales-cash').textContent = `$${r.sales_cash.toFixed(2)}`;
    document.getElementById('rep-sales-transfer').textContent = `$${r.sales_transfer.toFixed(2)}`;
    document.getElementById('rep-expenses').textContent = `$${r.total_expenses.toFixed(2)}`;
    
    const net = (r.sales_cash + r.sales_transfer) - r.total_expenses;
    document.getElementById('rep-net-revenue').textContent = `$${net.toFixed(2)}`;

    // Resetear Podio
    const podiumNames = ['top-1-name', 'top-2-name', 'top-3-name'];
    const podiumQtys = ['top-1-qty', 'top-2-qty', 'top-3-qty'];
    const podiumIcons = ['top-1-icon', 'top-2-icon', 'top-3-icon'];

    podiumNames.forEach((id, idx) => {
      document.getElementById(id).textContent = 'Sin ventas';
      document.getElementById(podiumQtys[idx]).textContent = '0 unidades';
      document.getElementById(podiumIcons[idx]).textContent = '🍧';
    });

    // Rellenar Podio Top 3 de los Más Vendidos
    if (items && items.length > 0) {
      for (let i = 0; i < Math.min(3, items.length); i++) {
        const item = items[i];
        const rank = i + 1; // 1er, 2do o 3er lugar

        // Determinar ícono del podio según categoría
        let icon = '🍦';
        if (item.category === 'Bebidas') icon = '🥤';
        else if (item.category === 'Cafetería') icon = '🥞';
        else if (item.category === 'Helados') icon = '🍨';

        document.getElementById(`top-${rank}-name`).textContent = item.product_name;
        document.getElementById(`top-${rank}-qty`).textContent = `${item.total_qty} unidades`;
        document.getElementById(`top-${rank}-icon`).textContent = icon;
      }
    }

    // Dibujar listado de tabla desglose
    tbody.innerHTML = '';
    if (!items || items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4">No se han registrado productos vendidos en este turno.</td></tr>';
      return;
    }

    items.forEach(item => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${item.product_name}</strong></td>
        <td><span class="permission-pill">${item.category}</span></td>
        <td>${item.total_qty} uds</td>
        <td><strong>$${item.total_revenue.toFixed(2)}</strong></td>
      `;
      tbody.appendChild(tr);
    });

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4">Error al cargar reportes: ${err.message}</td></tr>`;
  }
}

// --- REPORTES DE VENTA DIARIO (GENERAR TICKET) ---
async function showSalesReportModal() {
  try {
    const reportData = await apiCall('/finance/cash-register/report');
    const r = reportData.register;
    const items = reportData.items_sold;

    const formattedDate = new Date(r.opened_at).toLocaleDateString([], { day: '2-digit', month: '2-digit', year: 'numeric' });
    const formattedTime = new Date(r.opened_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    let itemsHtml = '';
    if (items && items.length > 0) {
      items.forEach(item => {
        itemsHtml += `
          <div class="product-line">
            <span>${item.total_qty}x ${item.product_name}</span>
            <span>$${item.total_revenue.toFixed(2)}</span>
          </div>
        `;
      });
    } else {
      itemsHtml = '<div class="receipt-subtitle">No se registraron ventas en este turno.</div>';
    }

    const receiptContent = `
      <div class="receipt-title">HELARTE</div>
      <div class="receipt-subtitle">REPORTE DIARIO DE VENTAS</div>
      <div class="receipt-divider"></div>
      
      <div class="receipt-row">
        <span>Fecha Apertura:</span>
        <span>${formattedDate} ${formattedTime}</span>
      </div>
      <div class="receipt-row">
        <span>Cajero Responsable:</span>
        <span>${r.opened_by}</span>
      </div>
      <div class="receipt-row">
        <span>ID Caja:</span>
        <span>#${r.id}</span>
      </div>
      
      <div class="receipt-divider"></div>
      <div class="receipt-title" style="font-size: 13px; text-align: left; font-weight: bold;">PRODUCTOS VENDIDOS:</div>
      <div class="receipt-products">
        ${itemsHtml}
      </div>
      
      <div class="receipt-divider"></div>
      
      <div class="receipt-row">
        <span>Monto Inicial Caja:</span>
        <span>$${r.initial_cash.toFixed(2)}</span>
      </div>
      <div class="receipt-row">
        <span>Ventas en Efectivo:</span>
        <span>+$${r.sales_cash.toFixed(2)}</span>
      </div>
      <div class="receipt-row">
        <span>Ventas Transferencia:</span>
        <span>+$${r.sales_transfer.toFixed(2)}</span>
      </div>
      <div class="receipt-row">
        <span>Gastos Operativos:</span>
        <span style="color:#C53030;">-$${r.total_expenses.toFixed(2)}</span>
      </div>
      
      <div class="receipt-divider"></div>
      
      <div class="receipt-row bold" style="font-weight: bold; font-size:14px;">
        <span>EFECTIVO ESPERADO:</span>
        <span>$${r.expected_cash.toFixed(2)}</span>
      </div>
      
      <div class="receipt-divider"></div>
      <div class="receipt-subtitle" style="margin-bottom: 0;">Made by Klyro &lt;3 2026</div>
    `;

    document.getElementById('report-receipt-content').innerHTML = receiptContent;
    document.getElementById('sales-report-modal').classList.add('active');

  } catch (err) {
    alert(`❌ Error al generar reporte: ${err.message}`);
  }
}

function closeSalesReportModal() {
  document.getElementById('sales-report-modal').classList.remove('active');
}

// =========================================================================
// MÓDULO: COMANDAS DIGITALES (KDS) & NOTIFICACIÓN SONORA
// =========================================================================

let lastSeenComandaId = 0;

// Sintetizar sonido de timbre digital de heladería (Web Audio API)
function playChimeSound() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    // Nota 1 (Ding)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(987.77, ctx.currentTime); // B5 (Frecuencia brillante)
    gain1.gain.setValueAtTime(0.15, ctx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.6);

    // Nota 2 (Dong)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1318.51, ctx.currentTime + 0.12); // E6 (Armónico ascendente)
    gain2.gain.setValueAtTime(0.15, ctx.currentTime + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(ctx.currentTime + 0.12);
    osc2.stop(ctx.currentTime + 0.8);
  } catch (e) {
    console.error("No se pudo reproducir la notificación sonora:", e);
  }
}

// Renderizar Tablero KDS (Comandas Digitales)
async function renderComandasView() {
  const container = document.getElementById('comandas-grid-container');
  // Evitar parpadeos feos, solo mostrar cargando si está vacío
  if (container.children.length === 0) {
    container.innerHTML = '<p class="loading">Cargando comandas pendientes...</p>';
  }
  
  try {
    const comandas = await apiCall('/kds/pending');
    container.innerHTML = '';
    
    if (comandas.length === 0) {
      container.innerHTML = `
        <div class="empty-cart-msg" style="grid-column: 1/-1; padding: 60px 0;">
          <span style="font-size: 54px; display: block; margin-bottom: 15px;">🧑‍🍳</span>
          <p>Cocina al día</p>
          <p class="sub">No hay comandas pendientes de preparación.</p>
        </div>
      `;
      return;
    }
    
    // Comprobar si hay alguna comanda con ID superior al último visto
    let hasNew = false;
    comandas.forEach(c => {
      if (lastSeenComandaId > 0 && c.id > lastSeenComandaId) {
        hasNew = true;
      }
    });
    
    // Actualizar el ID máximo visto
    const maxIdInList = Math.max(...comandas.map(c => c.id));
    if (lastSeenComandaId === 0 || maxIdInList > lastSeenComandaId) {
      lastSeenComandaId = maxIdInList;
    }
    
    if (hasNew) {
      playChimeSound();
      showToast('pedido nuevo');
    }
    
    comandas.forEach(c => {
      const card = document.createElement('div');
      card.className = 'comanda-card';
      card.id = `comanda-card-${c.id}`;
      
      const minutes = Math.floor((new Date() - new Date(c.created_at)) / 60000);
      let timeText = 'Hace un momento';
      if (minutes > 0) {
        timeText = `Hace ${minutes} min`;
      }
      
      let itemsHtml = '';
      c.items.forEach(item => {
        let flavorsText = '';
        if (item.flavors && item.flavors.length > 0) {
          flavorsText = `<span class="comanda-item-flavors">Sabores: ${item.flavors.join(', ')}</span>`;
        }
        itemsHtml += `
          <li class="comanda-item">
            <span class="comanda-item-qty">${item.quantity}x</span> <strong>${item.product_name}</strong>
            ${flavorsText}
          </li>
        `;
      });
      
      card.innerHTML = `
        <div class="comanda-header">
          <span class="comanda-id">#Ped-${String(c.id).padStart(3, '0')}</span>
          <span class="comanda-time">${timeText}</span>
        </div>
        <div class="comanda-body">
          <ul class="comanda-items-list">
            ${itemsHtml}
          </ul>
          ${c.notes ? `
          <div class="comanda-notes" style="margin-top: 10px; padding: 8px 10px; background-color: #FFFDF5; border-left: 3px solid #D69E2E; border-radius: 4px; font-size: 11px; color: #744210; word-break: break-word;">
            <strong>Obs:</strong> ${c.notes}
          </div>` : ''}
        </div>
        <div class="comanda-footer">
          <button class="btn-comanda-ready" data-id="${c.id}">✓ Despachar Pedido</button>
        </div>
      `;
      
      card.querySelector('.btn-comanda-ready').addEventListener('click', () => dispatchComanda(c.id));
      container.appendChild(card);
    });
  } catch (err) {
    container.innerHTML = `<p class="error-msg">Error al cargar comandas: ${err.message}</p>`;
  }
}

// Despachar una comanda (Listo en Cocina)
async function dispatchComanda(id) {
  const card = document.getElementById(`comanda-card-${id}`);
  if (card) {
    card.style.opacity = '0';
    card.style.transform = 'scale(0.95)';
  }
  
  setTimeout(async () => {
    try {
      await apiCall(`/kds/dispatch/${id}`, 'POST');
      renderComandasView();
    } catch (err) {
      alert(`❌ Error al despachar comanda: ${err.message}`);
      renderComandasView();
    }
  }, 300);
}

// Intervalo de Polling para Comandas en Cocina (cada 30 segundos)
setInterval(() => {
  const view = document.getElementById('comandas-view');
  if (view && view.classList.contains('active')) {
    renderComandasView();
  }
}, 30000);

// Función auxiliar para mostrar notificaciones flotantes (Toast)
function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `<span>🔔</span> <span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3800);
}
