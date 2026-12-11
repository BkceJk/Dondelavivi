<?php
// Apache y MySQL viven en el mismo servidor. Las tablets acceden por la IP
// del servidor, pero PHP conecta localmente para no depender de esa IP.
return [
    'host' => '127.0.0.1',
    'database' => 'donde_la_vivi_pos',
    'user' => 'Caja',
    'password' => '0626',
    'charset' => 'utf8mb4',
];
