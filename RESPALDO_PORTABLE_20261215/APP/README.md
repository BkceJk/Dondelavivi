# Donde la Vivi POS

App web para punto de venta de restaurante con Caja, Cocina, Documentos y Ajustes.

La version final trabaja contra XAMPP + MySQL. Los datos del negocio se guardan en la base `donde_la_vivi_pos`, no en JSON/localStorage del navegador.

## Puesta en marcha

1. Instala XAMPP en el computador servidor.
2. Copia esta carpeta como `C:\xampp\htdocs\donde-la-vivi`.
3. Ejecuta `INSTALAR_BD_XAMPP.bat` o importa manualmente `api/schema.sql`.
4. Abre `http://192.168.0.200/donde-la-vivi/`.

## Conexion por defecto

- Host MySQL: `192.168.0.200`
- Base de datos: `donde_la_vivi_pos`
- Usuario: `Caja`
- Contrasena: `0626`
- Charset: `utf8mb4`

Si necesitas cambiar estos datos desde la app, entra a `Ajustes > Conexion base de datos`. Al guardar desde la interfaz, PHP crea `api/config.local.php` y esa configuracion queda por encima de `api/config.php`. Si quieres volver a los valores por defecto, elimina `api/config.local.php`.

Lee `INSTALACION_SERVIDOR_XAMPP.md` para el paso a paso completo del computador servidor.

## Archivos principales

- `index.html`: aplicacion principal.
- `assets/app.js`: logica de carrito, cocina, metricas, tickets y cierre.
- `assets/styles.css`: temas claro, oscuro y automatico, con interfaz adaptable a computador y telefono.
- `api/config.php`: conexion MySQL por defecto.
- `api/schema.sql`: crea base, usuario y tablas.
- `INSTALAR_BD_XAMPP.bat`: importador rapido para XAMPP.
- `INSTALACION_SERVIDOR_XAMPP.md`: guia de instalacion.

## Reglas incluidas

- Ticket automatico `MMYYXXXX`, controlado por MySQL.
- No se puede vender si no se presiona `Iniciar ventas`.
- Los ingredientes quitados no descuentan precio.
- Los agregados suman segun su precio configurado.
- Las categorias de Caja se abren por subcategorias para evitar listas largas.
- Las subcategorias pueden ordenarse con los botones de subir/bajar y agruparse en un nivel interno sin mover ni borrar sus productos.
- Las carnes disponibles y el porcentaje de ahorro se administran desde Ajustes.
- El carrito admite comentarios para cocina y un telefono opcional para cualquier origen del pedido.
- Las boletas y Cocina agrupan productos iguales y muestran solo las variaciones necesarias.
- Ajustes muestra el total historico de tickets desde el 3 de julio de 2026.
- Cocina consulta pedidos nuevos desde MySQL cada minuto y tambien al entrar a la pestana.
- El cierre exporta PDF, guarda el reporte diario y limpia los pedidos del dia en MySQL.
