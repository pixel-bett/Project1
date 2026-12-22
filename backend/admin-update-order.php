<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';
require_once __DIR__ . '/activity-log.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

// Verify administrator access.
requireAdmin($pdo);

function orderUpdateResponse(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

// Only POST requests are allowed.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    orderUpdateResponse(405, [
        'success' => false,
        'message' => 'Only POST requests are allowed.',
    ]);
}

// Read JSON input.
$data = json_decode(
    file_get_contents('php://input') ?: '',
    true
);

if (!is_array($data)) {
    orderUpdateResponse(400, [
        'success' => false,
        'message' => 'Invalid JSON request.',
    ]);
}

// Validate order ID.
$orderId = filter_var(
    $data['order_id'] ?? null,
    FILTER_VALIDATE_INT
);

if (!$orderId || $orderId < 1) {
    orderUpdateResponse(422, [
        'success' => false,
        'message' => 'A valid order ID is required.',
    ]);
}

$allowedStatuses = [
    'pending',
    'preparing',
    'ready',
    'completed',
    'cancelled',
];

$allowedPaymentStatuses = [
    'unpaid',
    'paid',
    'refunded',
];

// Both fields are optional, but at least one must be sent.
$newStatus = $data['order_status'] ?? null;
$newPaymentStatus = $data['payment_status'] ?? null;

if ($newStatus === null && $newPaymentStatus === null) {
    orderUpdateResponse(422, [
        'success' => false,
        'message' => 'Send an order status or a payment status.',
    ]);
}

if (
    $newStatus !== null &&
    !in_array($newStatus, $allowedStatuses, true)
) {
    orderUpdateResponse(422, [
        'success' => false,
        'message' => 'Invalid order status.',
    ]);
}

if (
    $newPaymentStatus !== null &&
    !in_array($newPaymentStatus, $allowedPaymentStatuses, true)
) {
    orderUpdateResponse(422, [
        'success' => false,
        'message' => 'Invalid payment status.',
    ]);
}

try {
    // Check that the order exists.
    $checkStmt = $pdo->prepare(
        'SELECT id, order_status, payment_status
         FROM orders
         WHERE id = ?
         LIMIT 1'
    );

    $checkStmt->execute([$orderId]);
    $order = $checkStmt->fetch();

    if (!$order) {
        orderUpdateResponse(404, [
            'success' => false,
            'message' => 'Order not found.',
        ]);
    }

    $previousStatus = $order['order_status'];
    $previousPaymentStatus = $order['payment_status'];

    // Any field that was not sent keeps its current value.
    $finalStatus = $newStatus ?? $previousStatus;
    $finalPaymentStatus = $newPaymentStatus ?? $previousPaymentStatus;

    $updateStmt = $pdo->prepare(
        'UPDATE orders
         SET order_status = ?,
             payment_status = ?
         WHERE id = ?'
    );

    $updateStmt->execute([
        $finalStatus,
        $finalPaymentStatus,
        $orderId,
    ]);

    // Record each change that actually happened.
    if ($previousStatus !== $finalStatus) {
        logAdminActivity(
            $pdo,
            'order_status_updated',
            'order',
            (int) $orderId,
            "Order #{$orderId} status changed from {$previousStatus} to {$finalStatus}."
        );
    }

    if ($previousPaymentStatus !== $finalPaymentStatus) {
        logAdminActivity(
            $pdo,
            'order_payment_updated',
            'order',
            (int) $orderId,
            "Order #{$orderId} payment status changed from {$previousPaymentStatus} to {$finalPaymentStatus}."
        );
    }

    echo json_encode([
        'success' => true,
        'message' => 'Order updated successfully.',
        'order' => [
            'id' => (int) $orderId,
            'previous_status' => $previousStatus,
            'order_status' => $finalStatus,
            'previous_payment_status' => $previousPaymentStatus,
            'payment_status' => $finalPaymentStatus,
        ],
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    orderUpdateResponse(500, [
        'success' => false,
        'message' => 'Could not update the order.',
    ]);
}