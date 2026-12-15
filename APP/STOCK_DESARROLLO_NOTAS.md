# Inventario por ingrediente — copia de desarrollo

Esta carpeta contiene una copia de desarrollo de la aplicación. La aplicación operativa en `C:\xampp\htdocs\APP` no fue modificada.

## Comportamiento implementado

- Cada ingrediente puede quedar sin control de stock o con control activado.
- Se puede definir cantidad actual y umbral de alerta.
- El pedido consume la cantidad necesaria según la receta, cantidad de unidades, agregados y selecciones de carne.
- Si no alcanza el stock, la API rechaza el pedido.
- Si la cantidad queda igual o bajo el umbral, la interfaz muestra “Por agotarse”.
- Al eliminar un pedido, se devuelve el stock reservado.
- Las ediciones de pedido liberan la receta anterior y reservan la nueva dentro de la misma transacción.
- Se mantiene la compatibilidad con la disponibilidad binaria anterior.

## Prueba realizada

Se configuraron 3 panes de completos, se registró un pedido de 3 completos, se comprobó que el siguiente pedido quedara bloqueado y se eliminó el pedido de prueba. El stock volvió correctamente a 3.

La base de datos temporal de pruebas fue eliminada. No se instaló el cambio en la aplicación operativa.
