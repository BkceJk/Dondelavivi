# Instalacion servidor Donde la Vivi

Esta carpeta contiene la app web final para usar con XAMPP, Apache y MySQL. El computador servidor debe quedar con IP fija `192.168.0.200`.

## Datos finales

- URL esperada en la red: `http://192.168.0.200/donde-la-vivi/`
- Base de datos: `donde_la_vivi_pos`
- Usuario MySQL de la app: `Caja`
- Clave MySQL: `0626`
- Host MySQL configurado por defecto: `192.168.0.200`

## 1. Instalar XAMPP

1. Instala XAMPP en `C:\xampp`.
2. Abre el Panel de Control de XAMPP.
3. Ejecuta `INSTALAR_BD_XAMPP.bat` como administrador.
4. El instalador deja `Apache` y `MySQL` como servicios de Windows.
5. Si Windows pregunta por permisos de red/firewall, permite acceso en red privada.

## 2. Configurar IP fija del servidor

Configura el computador servidor con IP fija:

- IP: `192.168.0.200`
- Mascara: normalmente `255.255.255.0`
- Puerta de enlace: la IP del router en la misma red, normalmente `192.168.0.1`
- DNS: puedes usar el del router o `8.8.8.8`

Desde una tablet en la misma red, deberias poder abrir:

`http://192.168.0.200/`

## 3. Copiar la app a Apache

Copia esta carpeta `APP` a:

`C:\xampp\htdocs\donde-la-vivi`

Debe quedar asi:

`C:\xampp\htdocs\donde-la-vivi\index.html`

## 4. Crear base de datos y usuario

Opcion facil:

1. Entra a `C:\xampp\htdocs\donde-la-vivi`.
2. Ejecuta `INSTALAR_BD_XAMPP.bat`.

Ese `.bat` tambien abre el instalador `xampp-windows-x64-8.2.12-0-VS16-installer.exe` incluido en el paquete si XAMPP todavia no esta instalado. Luego copia la app, configura recuperacion automatica, instala Apache/MySQL como servicios e importa la base.

Opcion manual:

```bat
C:\xampp\mysql\bin\mysql.exe -u root < C:\xampp\htdocs\donde-la-vivi\api\schema.sql
```

El SQL crea:

- Base de datos `donde_la_vivi_pos`
- Usuario `Caja` con clave `0626`
- Permisos para conectarse desde la red con `Caja`@`%`
- Permisos locales con `Caja`@`localhost`
- Todas las tablas de pedidos, cierres, gastos, tickets, productos, agregados, promociones y carnes disponibles

El archivo `api/schema.sql` es idempotente: puede ejecutarse otra vez sobre una base ya creada. Usa `IF NOT EXISTS`, no borra tablas ni pedidos existentes, y agrega solamente columnas o indices faltantes. Entre las ampliaciones se incluyen `orders.sale_discount_percent`, `orders.sale_discount`, `orders.manual_charges_json`, `orders.notes` para comentarios de cocina y la tabla `meats` para administrar las carnes disponibles.

## 5. SQL de usuarios de red

El archivo `api/schema.sql` ya incluye:

```sql
CREATE USER IF NOT EXISTS 'Caja'@'%' IDENTIFIED BY '0626';
CREATE USER IF NOT EXISTS 'Caja'@'localhost' IDENTIFIED BY '0626';
ALTER USER 'Caja'@'%' IDENTIFIED BY '0626';
ALTER USER 'Caja'@'localhost' IDENTIFIED BY '0626';
GRANT ALL PRIVILEGES ON donde_la_vivi_pos.* TO 'Caja'@'%' WITH GRANT OPTION;
GRANT ALL PRIVILEGES ON donde_la_vivi_pos.* TO 'Caja'@'localhost' WITH GRANT OPTION;
FLUSH PRIVILEGES;
```

Uso `donde_la_vivi_pos.*` en vez de `*.*` para dar permisos completos solo sobre la base del negocio.

## 6. Revisar acceso remoto

Si una tablet o PC no carga pedidos:

1. Revisa que el servidor tenga IP `192.168.0.200`.
2. Revisa que Apache y MySQL esten iniciados en XAMPP.
3. Revisa el firewall de Windows y permite Apache/MySQL en red privada.
4. Revisa que el equipo cliente este en la misma red.
5. Entra a la app, abre `Ajustes`, y prueba:
   - Host MySQL: `192.168.0.200`
   - Base de datos: `donde_la_vivi_pos`
   - Usuario: `Caja`
   - Contrasena: `0626`

## 7. Abrir la app

En el servidor:

`http://127.0.0.1/donde-la-vivi/`

En tablets o equipos de la red:

`http://192.168.0.200/donde-la-vivi/`

## 8. Indicador de conexion

En la barra lateral, al lado de `Donde la Vivi`, aparece un punto:

- Verde: conectado a MySQL.
- Rojo: falta configurar o no hay conexion con la base de datos.

## 9. Credenciales internas para modificar pedidos

Para modificar pedidos desde Documentos:

- SSID: `Fe`
- PASS: `0626`

Estas credenciales estan en el codigo de la app, no en MySQL.

## 10. Archivos importantes

- `index.html`: app principal.
- `assets/app.js`: logica de la app.
- `api/config.php`: conexion por defecto a MySQL.
- `api/schema.sql`: crea base, usuario y tablas.
- `api/orders.php`: pedidos.
- `api/settings.php`: productos, agregados, categorias y promociones.
- `api/shift.php`: apertura/cierre de turno.
- `api/expenses.php`: gastos diarios.
- `api/tickets.php`: numero de ticket mensual.
- `api/status.php`: estado de conexion.

## 11. Nota importante

La app ya no depende de JSON/localStorage para guardar datos del negocio. Los pedidos, turnos, gastos, tickets, productos y ajustes se guardan en MySQL.

## 12. Evitar corrupcion de MySQL

- No finalices `mysqld.exe` desde el Administrador de tareas.
- Apache y MySQL quedan instalados como servicios para recibir un cierre limpio cuando Windows se apaga.
- Si necesitas detenerlos manualmente, ejecuta `DETENER_SERVIDOR.bat`.
- Ejecuta `RESPALDAR_BD.bat` periodicamente. Los respaldos quedan en la carpeta `RESPALDOS`.
- La configuracion agrega recuperacion automatica para tablas Aria y escritura durable para InnoDB.

## 13. Categorias futuras

En `Ajustes > Categorias y subcategorias` puedes crear y renombrar categorias principales, crear subcategorias, moverlas y eliminarlas cuando no tengan productos. Después usa `Guardar ajustes completos` para escribir todo en MySQL.
