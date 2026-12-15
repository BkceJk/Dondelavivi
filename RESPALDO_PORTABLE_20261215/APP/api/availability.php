<?php
require __DIR__.'/db.php';
require __DIR__.'/availability_lib.php';
try {
    $pdo=db();
    av_setup($pdo);
    if ($_SERVER['REQUEST_METHOD']==='GET') send_json(av_snapshot($pdo));
    if ($_SERVER['REQUEST_METHOD']!=='POST') send_json(['error'=>'Método no permitido'],405);
    $input=json_input();
    if (($input['action']??'')==='check') send_json(['violations'=>av_violations(av_snapshot($pdo),$input['items']??[])]);
    if (($input['action']??'')==='stock') {
        av_stock_set($pdo,(string)($input['id']??''),(bool)($input['controlled']??false),(int)($input['quantity']??0),(int)($input['lowThreshold']??0),'pagina');
        send_json(av_snapshot($pdo));
    }
    if (!str_starts_with($_SERVER['CONTENT_TYPE']??'','application/json')) send_json(['error'=>'Se requiere JSON'],415);
    $origin=$_SERVER['HTTP_ORIGIN']??'';
    if ($origin && parse_url($origin,PHP_URL_HOST)!==explode(':',$_SERVER['HTTP_HOST'])[0]) send_json(['error'=>'Origen no permitido'],403);
    if (($input['action']??'')!=='set' || !is_bool($input['available']??null)) send_json(['error'=>'Cambio inválido'],400);
    av_set($pdo,$input['ids']??[], $input['available'],'pagina');
    send_json(av_snapshot($pdo));
} catch (Throwable $e) {send_json(['error'=>$e->getMessage()],400);}
