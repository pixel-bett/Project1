<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

// Only GET requests are allowed.
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);

    echo json_encode([
        'success' => false,
        'message' => 'Only GET requests are allowed.',
    ]);
    exit;
}

// Verify administrator access.
requireAdmin($pdo);

try {
    // Retrieve orders, newest first.
    $stmt = $pdo->query(
        'SELECT
            id,
            user_id,
            customer_name,
            customer_phone,
            customer_email,
            order_type,
            table_number,
            delivery_address,
            source,
            subtotal,
            delivery_fee,
            total_amount,
            payment_method,
            payment_status,
            order_status,
            notes,
            created_at,
            updated_at
         FROM orders
         ORDER BY created_at DESC, id DESC'
    );

    $orders = $stmt->fetchAll();

    // Retrieve order items in one query.
    if (count($orders) > 0) {
        $orderIds = array_map(
            static fn(array $order): int => (int) $order['id'],
            $orders
        );

        $placeholders = implode(
            ',',
            array_fill(0, count($orderIds), '?')
        );

        $itemStmt = $pdo->prepare(
            "SELECT
                id,
                order_id,
                menu_item_id,
                item_name,
                quantity,
                unit_price,
                subtotal,
                created_at
             FROM order_items
             WHERE order_id IN ($placeholders)
             ORDER BY id ASC"
        );

        $itemStmt->execute($orderIds);
        $allItems = $itemStmt->fetchAll();

        // Group items under their respective orders.
        $itemsByOrder = [];

        foreach ($allItems as $item) {
            $orderId = (int) $item['order_id'];

            $item['id'] = (int) $item['id'];
            $item['order_id'] = $orderId;

            $item['menu_item_id'] = $item['menu_item_id'] !== null
                ? (int) $item['menu_item_id']
                : null;

            $item['quantity'] = (int) $item['quantity'];

            if (!isset($itemsByOrder[$orderId])) {
                $itemsByOrder[$orderId] = [];
            }

            $itemsByOrder[$orderId][] = $item;
        }

        // Attach items to each order.
        foreach ($orders as &$order) {
            $orderId = (int) $order['id'];

            $order['id'] = $orderId;

            $order['user_id'] = $order['user_id'] !== null
                ? (int) $order['user_id']
                : null;

            $order['items'] = $itemsByOrder[$orderId] ?? [];
        }

        unset($order);

    } else {
        $orders = [];
    }

    echo json_encode([
        'success' => true,
        'message' => 'Orders retrieved successfully.',
        'total' => count($orders),
        'orders' => $orders,
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    http_response_code(500);

    echo json_encode([
        'success' => false,
        'message' => 'Could not retrieve orders.',
    ]);
}