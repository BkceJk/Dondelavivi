<?php
require __DIR__ . '/db.php';
require_once __DIR__ . '/staff_access.php';

function clean_username(string $value): string { return strtolower(trim(preg_replace('/[^a-zA-Z0-9._-]/','',$value))); }
function user_input(array $input, bool $registration=false): array {
    $display=trim((string)($input['displayName'] ?? ''));
    $username=clean_username((string)($input['username'] ?? ''));
    if ($display==='' || mb_strlen($display)>80) throw new InvalidArgumentException('Ingresa un nombre de entre 1 y 80 caracteres.');
    if (!preg_match('/^[a-z0-9][a-z0-9._-]{2,31}$/',$username)) throw new InvalidArgumentException('El usuario debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.');
    if ($registration) {
        $pin=(string)($input['pin'] ?? '');
        if (!preg_match('/^\d{4,8}$/',$pin)) throw new InvalidArgumentException('El PIN debe contener entre 4 y 8 números.');
        $role=in_array($input['role'] ?? 'cashier',['cashier','manager'],true)?$input['role']:'cashier';
        return compact('display','username','pin','role');
    }
    return compact('display','username');
}
function cli(PDO $pdo, array $args): void {
    $command=$args[1] ?? '';
    if ($command==='outbox') {
        $rows=$pdo->query("SELECT o.id,u.display_name,u.username,u.role,u.created_at FROM staff_approval_outbox o JOIN staff_users u ON u.id=o.user_id WHERE o.status='pending' ORDER BY o.id LIMIT 20")->fetchAll();
        echo json_encode($rows,JSON_UNESCAPED_UNICODE); return;
    }
    if ($command==='sent') { $pdo->prepare("UPDATE staff_approval_outbox SET status='sent',sent_at=NOW() WHERE id=? AND status='pending'")->execute([(int)($args[2]??0)]); echo json_encode(['ok'=>true]); return; }
    if ($command==='decision') {
        $id=(int)($args[2]??0); $decision=$args[3]??'';
        if (!in_array($decision,['approve','reject'],true)) throw new InvalidArgumentException('Decisión inválida.');
        $pdo->beginTransaction();
        $stmt=$pdo->prepare('SELECT o.id AS approval_id,o.user_id,u.id,o.status AS approval_status,u.display_name,u.username,u.role,u.status AS user_status FROM staff_approval_outbox o JOIN staff_users u ON u.id=o.user_id WHERE o.id=? FOR UPDATE');$stmt->execute([$id]);$row=$stmt->fetch();
        if (!$row) throw new RuntimeException('Solicitud no encontrada.');
        if (!in_array($row['approval_status'],['pending','sent'],true)) { $pdo->commit(); echo json_encode(['ok'=>false,'message'=>'Esta solicitud ya fue resuelta.']); return; }
        $status=$decision==='approve'?'approved':'rejected';
        $pdo->prepare('UPDATE staff_users SET status=?,approved_at=IF(?="approved",NOW(),NULL) WHERE id=?')->execute([$status,$status,$row['user_id']]);
        $pdo->prepare('UPDATE staff_approval_outbox SET status="resolved",resolved_at=NOW(),decision=? WHERE id=? AND status IN ("pending","sent")')->execute([$decision,$id]);
        $row['status']=$status;
        $pdo->commit(); echo json_encode(['ok'=>true,'decision'=>$decision,'user'=>staff_public($row)]); return;
    }
    throw new InvalidArgumentException('Comando de usuarios inválido.');
}
try {
    $pdo=db();
    if (PHP_SAPI==='cli') { cli($pdo,$argv); exit; }
    $method=$_SERVER['REQUEST_METHOD']; $action=$_GET['action'] ?? '';
    if ($method==='GET' && $action==='me') { $actor=staff_actor($pdo); send_json(['user'=>$actor]); }
    if ($method==='GET' && $action==='list') { $actor=staff_actor($pdo); if (!$actor || $actor['role']!=='manager') send_json(['error'=>'Se requiere una sesión de encargado.'],403); $rows=$pdo->query('SELECT id,display_name,username,role,status,created_at,approved_at FROM staff_users ORDER BY created_at DESC')->fetchAll(); send_json(['users'=>array_map('staff_public',$rows)]); }
    if ($method==='POST' && $action==='register') {
        $data=user_input(json_input(),true);
        $exists=$pdo->prepare('SELECT id,status FROM staff_users WHERE username=?');$exists->execute([$data['username']]);
        if ($exists->fetch()) send_json(['error'=>'Ese usuario ya está registrado o tiene una solicitud pendiente.'],409);
        $pdo->beginTransaction();
        $stmt=$pdo->prepare('INSERT INTO staff_users (display_name,username,pin_hash,role,status,created_at) VALUES (?,?,?,?,"pending",NOW())');
        $stmt->execute([$data['display'],$data['username'],password_hash($data['pin'],PASSWORD_DEFAULT),$data['role']]);$id=(int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO staff_approval_outbox (user_id,status,created_at) VALUES (?,"pending",NOW())')->execute([$id]);$pdo->commit();
        send_json(['ok'=>true,'message'=>'Solicitud enviada a aprobación por Telegram.','user'=>['id'=>$id,'displayName'=>$data['display'],'username'=>$data['username'],'role'=>$data['role'],'status'=>'pending']],201);
    }
    if ($method==='POST' && $action==='login') {
        $input=json_input();$username=clean_username((string)($input['username']??''));$pin=(string)($input['pin']??'');
        $stmt=$pdo->prepare('SELECT * FROM staff_users WHERE username=? LIMIT 1');$stmt->execute([$username]);$user=$stmt->fetch();
        if (!$user || !password_verify($pin,$user['pin_hash'])) send_json(['error'=>'Usuario o PIN incorrecto.'],401);
        if ($user['status']!=='approved') send_json(['error'=>$user['status']==='pending'?'Tu solicitud sigue pendiente de aprobación.':'Este usuario no está habilitado.'],403);
        $token=bin2hex(random_bytes(32));$pdo->prepare('INSERT INTO staff_sessions (user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 12 HOUR),NOW(),NOW())')->execute([$user['id'],hash('sha256',$token)]);
        send_json(['token'=>$token,'expiresInSeconds'=>43200,'user'=>staff_public($user)]);
    }
    if ($method==='POST' && $action==='logout') { $token=trim((string)($_SERVER['HTTP_X_STAFF_SESSION']??''));if($token!=='')$pdo->prepare('DELETE FROM staff_sessions WHERE token_hash=?')->execute([hash('sha256',$token)]);send_json(['ok'=>true]); }
    send_json(['error'=>'Método o acción no permitida.'],405);
} catch (Throwable $error) { if(isset($pdo)&&$pdo->inTransaction())$pdo->rollBack(); if($error instanceof InvalidArgumentException) send_json(['error'=>$error->getMessage()],400); fail($error); }
