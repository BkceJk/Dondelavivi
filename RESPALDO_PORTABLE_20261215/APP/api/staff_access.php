<?php
function staff_public(array $row): array {
    return ['id'=>(int)$row['id'], 'displayName'=>$row['display_name'], 'username'=>$row['username'], 'role'=>$row['role'], 'status'=>$row['status']];
}
function staff_actor(PDO $pdo): ?array {
    $token = trim((string)($_SERVER['HTTP_X_STAFF_SESSION'] ?? ''));
    if ($token === '' || strlen($token) < 32) return null;
    $stmt=$pdo->prepare('SELECT u.* FROM staff_sessions s JOIN staff_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>NOW() AND u.status="approved" LIMIT 1');
    $stmt->execute([hash('sha256',$token)]);
    $user=$stmt->fetch();
    if (!$user) return null;
    $pdo->prepare('UPDATE staff_sessions SET last_seen_at=NOW() WHERE token_hash=?')->execute([hash('sha256',$token)]);
    return staff_public($user);
}
function staff_log(PDO $pdo, ?array $actor, string $action, string $entityType, string $entityId, array $details=[]): void {
    if (!$actor) return;
    $stmt=$pdo->prepare('INSERT INTO staff_activity_log (user_id,action,entity_type,entity_id,details_json,created_at) VALUES (?,?,?,?,?,NOW())');
    $stmt->execute([(int)$actor['id'],$action,$entityType,$entityId,json_encode($details,JSON_UNESCAPED_UNICODE)]);
}
