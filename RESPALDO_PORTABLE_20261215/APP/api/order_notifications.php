<?php
// Backend helper. The configuration remains outside Apache's document root.
function notification_content(array $order): array
{
    $fields=['customerName','paymentMethod','source','callbackPhone','notes','delivery','fulfillmentType','scheduledTime','items','manualCharges','subtotal','saleDiscountPercent','saleDiscount','total'];
    $content=[];
    foreach($fields as $field)$content[$field]=$order[$field]??null;
    // Ignore object key order, but preserve unit/component order because it identifies customizations.
    $canonical=function($value) use (&$canonical) {
        if(!is_array($value))return $value;
        if(!array_is_list($value))ksort($value);
        return array_map($canonical,$value);
    };
    return $canonical($content);
}
function notification_enqueue(PDO $pdo, array $order, string $type = 'order.created', ?array $previous = null): void
{
    // New orders never create Telegram notifications, including calls from an older client.
    if(!in_array($type,['order.ready','order.updated'],true))return;
    if($type==='order.updated' && (!$previous || notification_content($previous)==notification_content($order)))return;
    $event = [
        'event' => $type,
        'eventId' => $type . ':' . (string) $order['id'] . ($type==='order.updated'?':'.bin2hex(random_bytes(12)):''),
        'occurredAt' => date('c'),
        'order' => $order,
    ];
    if($previous && $type==='order.updated')$event['previousOrder']=$previous;
    $sql=$pdo->getAttribute(PDO::ATTR_DRIVER_NAME)==='sqlite'
        ?'INSERT OR IGNORE INTO order_notification_outbox (event_id, payload_json) VALUES (?, ?)'
        :'INSERT INTO order_notification_outbox (event_id, payload_json) VALUES (?, ?) ON DUPLICATE KEY UPDATE event_id=VALUES(event_id)';
    $stmt = $pdo->prepare($sql);
    $stmt->execute([$event['eventId'], json_encode($event, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
}
function notification_patch(PDO $pdo, array $before, array $after): void
{
    if(notification_content($before)!=notification_content($after))notification_enqueue($pdo,$after,'order.updated',$before);
    if(($before['status']??'')!=='Listo para entrega' && ($after['status']??'')==='Listo para entrega')notification_enqueue($pdo,$after,'order.ready');
}

function notification_send(string $json, array $config): array
{
    $curl = curl_init($config['url']);
    curl_setopt_array($curl, [
        CURLOPT_POST => true, CURLOPT_POSTFIELDS => $json,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', $config['header'] . ': ' . $config['secret']],
        CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 90,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    curl_exec($curl);
    $code = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    $errno = curl_errno($curl);
    curl_close($curl);
    if ($errno === 0 && $code >= 200 && $code < 300) {
        return ['status' => 'sent', 'error' => null];
    }
    // Only retry errors proving that the workflow was not invoked.
    $safeRetry = in_array($errno, [6, 7], true) || ($errno === 0 && in_array($code, [401, 403, 404, 429], true));
    return ['status' => $safeRetry ? 'pending' : 'review_required', 'error' => "HTTP $code; cURL $errno"];
}

function notification_process(PDO $pdo, callable $send, int $limit = 10): int
{
    $stmt = $pdo->prepare("SELECT * FROM order_notification_outbox WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY created_at, event_id LIMIT " . max(1, (int) $limit));
    $stmt->execute([date('Y-m-d H:i:s')]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as $row) {
        $claim = $pdo->prepare("UPDATE order_notification_outbox SET status = 'sending', attempts = attempts + 1 WHERE event_id = ? AND status = 'pending'");
        $claim->execute([$row['event_id']]);
        if ($claim->rowCount() !== 1) continue;
        try {
            $result = $send($row['payload_json']);
        } catch (Throwable $error) {
            $result = ['status' => 'review_required', 'error' => 'Transport exception'];
        }
        $update = $pdo->prepare('UPDATE order_notification_outbox SET status = ?, last_error = ?, next_attempt_at = ?, sent_at = ? WHERE event_id = ?');
        $update->execute([
            $result['status'], $result['error'], date('Y-m-d H:i:s', time() + min(300, 15 * (2 ** min(4, (int) $row['attempts'])))),
            $result['status'] === 'sent' ? date('Y-m-d H:i:s') : null, $row['event_id'],
        ]);
    }
    return count($rows);
}
