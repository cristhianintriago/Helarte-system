# HELARTE 🍨 - Sistema POS Web para Heladerías

HELARTE es un sistema de punto de venta (POS) web diseñado para heladerías, optimizado para ser responsivo (mobile-first, tablet y desktop-friendly), y dotado de seguridad basada en roles (RBAC) e inventario automatizado de stock de sabores.

Este sistema cuenta con una **arquitectura dual inteligente**:
1. **Modo Servidor (Full-Stack)**: Se conecta con una API REST en Node.js, Express y una base de datos relacional SQLite.
2. **Modo Demo (Standalone)**: Si el servidor no está corriendo, la interfaz web lo detecta automáticamente y activa un motor de simulación local usando `localStorage`, lo que te permite probar todas las funciones inmediatamente abriendo el archivo `index.html` en el navegador.

---

## Estructura del Proyecto

```text
helarte-pos/
├── backend/
│   ├── db.js          # Inicialización y sembrado de la Base de Datos SQLite
│   └── server.js      # Servidor Express.js, APIs REST y Middleware de RBAC (JWT)
├── frontend/
│   ├── index.html     # Estructura del Punto de Venta (SPA)
│   ├── style.css      # Estilos premium, paleta pastel (rosa, celeste, blanco) y responsive
│   └── app.js         # Lógica interactiva del cliente, carrito, modales y simulador local
├── database.sql       # Script DDL SQL de referencia para la Base de Datos Relacional
├── package.json       # Configuración de Node y dependencias npm
└── README.md          # Guía de uso e instalación
```

---

## Cómo Ejecutar el Proyecto

### Opción A: Prueba Rápida Standalone (Sin Servidor)
Puedes probar de forma inmediata toda la funcionalidad del frontend (carrito, modal de sabores, descuentos de litros de stock, registros de caja, gastos, usuarios y roles):
1. Navega a `frontend/` y abre el archivo `index.html` en cualquier navegador web (puedes simplemente hacer doble clic en el archivo).
2. Verás en la esquina superior derecha el indicador en amarillo: **Modo Demo (Local)**.
3. Inicia sesión usando las credenciales por defecto:
   - **Usuario:** `root`
   - **Contraseña:** `root123`

### Opción B: Modo Full-Stack (Servidor Express + SQLite)
Para iniciar la base de datos relacional SQLite y la API REST en tu máquina local:
1. Asegúrate de tener instalado **Node.js** (versión 16 o superior).
2. Instala las dependencias en la raíz del proyecto ejecutando:
   ```bash
   npm install
   ```
3. Ejecuta el servidor:
   ```bash
   npm start
   ```
   *(El script inicializará la base de datos SQLite creando el archivo `helarte.db` en la raíz del proyecto, generará las tablas y sembrará los datos por defecto).*
4. Abre tu navegador e ingresa a: **`http://localhost:3000`**
5. El sistema detectará el backend de forma automática y mostrará en la esquina superior derecha: **Servidor Conectado (API)** en verde.

---

## Credenciales de Acceso Inicial

* **Usuario Maestro:** `root`
* **Contraseña:** `root123`

*(En el servidor backend, esta contraseña se verifica y los nuevos usuarios creados tendrán sus contraseñas hasheadas en base de datos con `bcryptjs` de forma segura).*

---

## Módulos Desarrollados

1. **Autenticación y Roles (RBAC)**:
   - Inicio de sesión con validación JWT en backend y simulación local.
   - Panel de administración para crear nuevos roles asignándoles permisos específicos (`manage_users`, `manage_catalog`, `make_sales`, `manage_finance`).
   - Registro de perfiles de usuario asignándoles los roles creados.
2. **Catálogo de Sabores e Inventario**:
   - Registro, edición y eliminación de sabores.
   - Cada porción de helado vendida (1 bola = 0.1 litros) descuenta de forma automática el stock del sabor seleccionado.
   - Creación de productos con configuraciones de sabores variables (ej. "Copa Helarte" configurada con 2 sabores, obligará al cajero a elegir exactamente 2 sabores en la venta).
3. **Flujo de Ventas (POS)**:
   - Interfaz táctil y responsiva con buscador de productos.
   - Al agregar productos con sabores, se abre un modal dinámico para seleccionar las bolas de helado del inventario activo.
   - Selección de método de pago: **Efectivo** o **Transferencia**.
4. **Caja y Finanzas**:
   - Formulario para registrar egresos/gastos operativos de caja asignados al turno.
   - Cuadre de caja consolidando: Ventas en Efectivo, Ventas por Transferencia, Gastos y Cálculo del Efectivo Esperado `(Inicial + Efectivo Ventas - Gastos)`.
   - Cierre de Caja/Turno calculando la diferencia (Sobrante o Faltante).
