<?php
function closure_validate_document(array $input): array
{
    $document = $input['document'] ?? null;
    if (!is_array($document) || !is_string($document['data'] ?? null)) {
        throw new InvalidArgumentException('Falta el PDF del cierre. Actualiza la página de Caja e intenta nuevamente.');
    }
    if (strlen($document['data']) > 9 * 1024 * 1024) throw new InvalidArgumentException('El PDF de cierre supera el tamaño permitido.');
    $pdf = base64_decode($document['data'], true);
    if ($pdf === false || strlen($pdf) < 50 || substr($pdf, 0, 5) !== '%PDF-' || strpos(substr($pdf, -1024), '%%EOF') === false) {
        throw new InvalidArgumentException('El documento del cierre no es un PDF válido.');
    }
    if (!preg_match('/^cierre-donde-la-vivi-\d{4}-\d{2}-\d{2}\.pdf$/', $document['filename'] ?? '')) {
        throw new InvalidArgumentException('Nombre de PDF inválido.');
    }
    return ['data'=>$document['data'], 'filename'=>$document['filename'], 'mimeType'=>'application/pdf', 'sha256'=>hash('sha256', $pdf)];
}

function closure_event(int $id, array $input, int $total): array
{
    $money = fn($n) => '$' . number_format((float)$n, 0, ',', '.');
    $orders = $input['orders'] ?? [];
    $payments = [];
    foreach ($orders as $order) {
        $method = (string)($order['paymentMethod'] ?? 'Otro');
        $payments[$method] = ($payments[$method] ?? 0) + (int)($order['total'] ?? 0);
    }
    $summary = $input['closeSummary'] ?? [];
    $summary['total'] = $total;
    $summary['orders'] = count($orders);
    $summary['byPayment'] = $payments;
    $summary['openingCash'] = (int)($input['openingCash'] ?? 0);
    $summary['tomorrowCash'] = (int)($input['tomorrowCash'] ?? 0);
    $lines = [
        'CIERRE DE TURNO - Donde la Viví',
        'Fecha: ' . (string)($input['shiftDate'] ?? '') . ' | Cierre #' . $id,
        'Ventas: ' . $money($total) . ' | Pedidos: ' . count($orders),
        'Efectivo: ' . $money($payments['Efectivo'] ?? 0),
        'Transferencia: ' . $money($payments['Transferencia'] ?? 0),
        'Débito: ' . $money($payments['Debito'] ?? 0) . ' | Otro: ' . $money($payments['Otro'] ?? 0),
        'Apertura: ' . $money($summary['openingCash']),
        'Gastos: ' . $money($summary['expensesTotal'] ?? 0) . ' | Delivery: ' . $money($summary['deliveryTotal'] ?? 0),
        'Ahorro: ' . $money($summary['saving'] ?? 0) . ' | Reserva siguiente turno: ' . $money($summary['tomorrowCash']),
        'Disponible final según informe: ' . $money($summary['available'] ?? 0),
        'PDF completo adjunto.',
    ];
    return [
        'event'=>'shift.closed', 'eventId'=>'shift.closed:'.$id, 'occurredAt'=>date('c'),
        'closureId'=>$id, 'summary'=>$summary, 'message'=>implode("\n",$lines),
        'document'=>$input['document'],
    ];
}

function closure_enqueue(PDO $pdo, int $id, array $input, int $total): void
{
    $event = closure_event($id, $input, $total);
    $stmt=$pdo->prepare('INSERT INTO order_notification_outbox (event_id,payload_json) VALUES (?,?)');
    $stmt->execute([$event['eventId'], json_encode($event,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)]);
}
