# Respaldo portable Donde la Vivi

Este paquete contiene la aplicación completa y una copia de la base de datos con el catálogo, configuraciones, usuarios, stock, gastos e históricos.

## Contenido

- `APP/`: página completa para copiar dentro de `C:\xampp\htdocs\APP`.
- `BASE_DATOS_COMPLETA_LIMPIA.sql`: base completa lista para importar.
- `XAMPP_CONFIG/`: copias de referencia de Apache, PHP y MariaDB.

## Importación en otro equipo

1. Instalar XAMPP con Apache, MySQL/MariaDB y PHP.
2. Copiar la carpeta `APP` a `C:\xampp\htdocs\APP`.
3. Encender Apache y MySQL.
4. Abrir phpMyAdmin, crear o seleccionar la base `donde_la_vivi_pos` e importar `BASE_DATOS_COMPLETA_LIMPIA.sql`.
5. Abrir `http://localhost/APP/`.

El SQL conserva la estructura de pedidos, pero deja los pedidos en cero y la caja cerrada para comenzar un equipo nuevo. Se conservan los cierres y gastos históricos.

El día comercial queda configurado desde las 05:00 hasta las 04:59 del día siguiente. Los pedidos, gastos y cierres de caja usan ese mismo criterio.

Antes de importar en un equipo que ya tenga una base con información, hacer un respaldo de esa base.
