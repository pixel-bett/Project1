<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

/*
|--------------------------------------------------------------------------
| EMBER HOUSE - CREATE ORDER
|--------------------------------------------------------------------------
| Supports:
| - Online customer orders
| - Administrator-entered orders
|
| Expected JSON fields:
| customer_name, customer_phone, customer_email,
| order_type, table_number, delivery_address,
| source, user_id, payment_method, notes,
| items: [{ menu_item_id, quantity }]
|--------------------------------------------------------------------------
*/

header('Cache-Control: no-store');

function orderResponse(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

// Only POST requests are accepted.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    orderResponse(405, [
        'success' => false,
        'message' => 'Only POST requests are allowed.',
    ]);
}

// Read and validate JSON.
$rawInput = file_get_contents('php://input');
$data = json_decode($rawInput ?: '', true);

if (!is_array($data)) {
    orderResponse(400, [
        'success' => false,
        'message' => 'Invalid JSON request.',
    ]);
}

// Determine order source.
$source = $data['source'] ?? 'online';

if (!in_array($source, ['online', 'admin'], true)) {
    orderResponse(400, [
        'success' => false,
        'message' => 'Invalid order source.',
    ]);
}

// Authenticate according to the order source.
try {
    if ($source === 'admin') {
        require_once __DIR__ . '/admin-guard.php';
        $admin = requireAdmin($pdo);
    } else {
        session_set_cookie_params([
            'httponly' => true,
            'secure' => false,
            'samesite' => 'Lax',
        ]);

        session_start();
    }

    // Collect customer information.
    $customerName = trim((string) ($data['customer_name'] ?? ''));
    $customerPhone = trim((string) ($data['customer_phone'] ?? ''));
    $customerEmail = trim((string) ($data['customer_email'] ?? ''));

    if ($customerName === '' || strlen($customerName) > 100) {
        orderResponse(422, [
            'success' => false,
            'message' => 'Enter a valid customer name.',
        ]);
    }

    if ($customerPhone === '' || strlen($customerPhone) > 30) {
        orderResponse(422, [
            'success' => false,
            'message' => 'Enter a valid customer phone number.',
        ]);
    }

    if ($customerEmail !== '') {
        if (
            strlen($customerEmail) > 255 ||
            !filter_var($customerEmail, FILTER_VALIDATE_EMAIL)
        ) {
            orderResponse(422, [
                'success' => false,
                'message' => 'Enter a valid customer email address.',
            ]);
        }
    } else {
        $customerEmail = null;
    }

    // Validate order type.
    $orderType = $data['order_type'] ?? '';

    if (!in_array(
        $orderType,
        ['dine_in', 'takeaway', 'delivery'],
        true
    )) {
        orderResponse(422, [
            'success' => false,
            'message' => 'Invalid order type.',
        ]);
    }

    $tableNumber = trim((string) ($data['table_number'] ?? ''));
    $deliveryAddress = trim((string) ($data['delivery_address'] ?? ''));

    if ($orderType === 'delivery' && $deliveryAddress === '') {
        orderResponse(422, [
            'success' => false,
            'message' => 'A delivery address is required.',
        ]);
    }

    if (strlen($tableNumber) > 20 || strlen($deliveryAddress) > 2000) {
        orderResponse(422, [
            'success' => false,
            'message' => 'Order location information is too long.',
        ]);
    }

    // Only retain fields relevant to the selected order type.
    if ($orderType !== 'dine_in') {
        $tableNumber = null;
    } else {
        $tableNumber = $tableNumber !== '' ? $tableNumber : null;
    }

    if ($orderType !== 'delivery') {
        $deliveryAddress = null;
    }

    // Optional order notes.
    $notes = trim((string) ($data['notes'] ?? ''));

    if (strlen($notes) > 2000) {
        orderResponse(422, [
            'success' => false,
            'message' => 'Order notes are too long.',
        ]);
    }

    $notes = $notes !== '' ? $notes : null;

    // Optional payment method.
    $paymentMethod = trim((string) ($data['payment_method'] ?? ''));

    if (strlen($paymentMethod) > 50) {
        orderResponse(422, [
            'success' => false,
            'message' => 'Invalid payment method.',
        ]);
    }

    $paymentMethod = $paymentMethod !== '' ? $paymentMethod : null;

    /*
    |--------------------------------------------------------------------------
    | CUSTOMER ACCOUNT
    |--------------------------------------------------------------------------
    */

    $customerUserId = null;

    if ($source === 'online') {
        // Use the logged-in customer's session, never a browser-supplied ID.
        if (isset($_SESSION['user_id'])) {
            $customerUserId = (int) $_SESSION['user_id'];

            $customerStmt = $pdo->prepare(
                "SELECT id
                 FROM users
                 WHERE id = ?
                   AND role = 'customer'
                   AND account_status = 'active'
                 LIMIT 1"
            );

            $customerStmt->execute([$customerUserId]);

            if (!$customerStmt->fetch()) {
                orderResponse(403, [
                    'success' => false,
                    'message' => 'Your customer account is not active.',
                ]);
            }
        }
    } else {
        // Staff may optionally link an order to an existing customer.
        $requestedUserId = $data['user_id'] ?? null;

        if ($requestedUserId !== null && $requestedUserId !== '') {
            $customerUserId = filter_var(
                $requestedUserId,
                FILTER_VALIDATE_INT
            );

            if (!$customerUserId || $customerUserId < 1) {
                orderResponse(422, [
                    'success' => false,
                    'message' => 'Invalid customer account.',
                ]);
            }

            $customerStmt = $pdo->prepare(
                "SELECT id
                 FROM users
                 WHERE id = ?
                   AND role = 'customer'
                   AND account_status = 'active'
                 LIMIT 1"
            );

            $customerStmt->execute([$customerUserId]);

            if (!$customerStmt->fetch()) {
                orderResponse(422, [
                    'success' => false,
                    'message' => 'The selected customer account is unavailable.',
                ]);
            }
        }
    }

    /*
    |--------------------------------------------------------------------------
    | ORDER ITEMS
    |--------------------------------------------------------------------------
    */

    $items = $data['items'] ?? null;

    if (!is_array($items) || count($items) < 1 || count($items) > 50) {
        orderResponse(422, [
            'success' => false,
            'message' => 'An order must contain between 1 and 50 item entries.',
        ]);
    }

    // Combine duplicate menu item IDs.
    $quantities = [];

    foreach ($items as $item) {
        if (!is_array($item)) {
            orderResponse(422, [
                'success' => false,
                'message' => 'Invalid order item.',
            ]);
        }

        $menuItemId = filter_var(
            $item['menu_item_id'] ?? null,
            FILTER_VALIDATE_INT
        );

        $quantity = filter_var(
            $item['quantity'] ?? null,
            FILTER_VALIDATE_INT
        );

        if (!$menuItemId || $menuItemId < 1) {
            orderResponse(422, [
                'success' => false,
                'message' => 'Invalid menu item.',
            ]);
        }

        if (!$quantity || $quantity < 1 || $quantity > 50) {
            orderResponse(422, [
                'success' => false,
                'message' => 'Each item quantity must be between 1 and 50.',
            ]);
        }

        $quantities[$menuItemId] = (
            $quantities[$menuItemId] ?? 0
        ) + $quantity;

        if ($quantities[$menuItemId] > 50) {
            orderResponse(422, [
                'success' => false,
                'message' => 'The maximum quantity per dish is 50.',
            ]);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | DATABASE TRANSACTION
    |--------------------------------------------------------------------------
    */

    $pdo->beginTransaction();

    $menuItemIds = array_keys($quantities);
    $placeholders = implode(',', array_fill(0, count($menuItemIds), '?'));

    $menuStmt = $pdo->prepare(
        "SELECT id, name, price, is_available
         FROM menu_items
         WHERE id IN ($placeholders)
         FOR UPDATE"
    );

    $menuStmt->execute($menuItemIds);
    $menuItems = $menuStmt->fetchAll();

    if (count($menuItems) !== count($menuItemIds)) {
        $pdo->rollBack();

        orderResponse(422, [
            'success' => false,
            'message' => 'One or more selected dishes do not exist.',
        ]);
    }

    $subtotalCents = 0;
    $orderLines = [];

    foreach ($menuItems as $menuItem) {
        if ((int) $menuItem['is_available'] !== 1) {
            $pdo->rollBack();

            orderResponse(422, [
                'success' => false,
                'message' => $menuItem['name'] . ' is currently unavailable.',
            ]);
        }

        $menuItemId = (int) $menuItem['id'];
        $quantity = $quantities[$menuItemId];

        // Convert the database price into integer cents.
        $unitPriceCents = (int) round(
            (float) $menuItem['price'] * 100
        );

        $lineSubtotalCents = $unitPriceCents * $quantity;

        $subtotalCents += $lineSubtotalCents;

        $orderLines[] = [
            'menu_item_id' => $menuItemId,
            'item_name' => $menuItem['name'],
            'quantity' => $quantity,
            'unit_price' => number_format(
                $unitPriceCents / 100,
                2,
                '.',
                ''
            ),
            'subtotal' => number_format(
                $lineSubtotalCents / 100,
                2,
                '.',
                ''
            ),
        ];
    }

    if ($subtotalCents <= 0 || $subtotalCents > 9999999999) {
        $pdo->rollBack();

        orderResponse(422, [
            'success' => false,
            'message' => 'The order total is outside the allowed range.',
        ]);
    }

    // Delivery fee is currently zero.
    $deliveryFeeCents = 0;
    $totalCents = $subtotalCents + $deliveryFeeCents;

    $subtotal = number_format($subtotalCents / 100, 2, '.', '');
    $deliveryFee = number_format($deliveryFeeCents / 100, 2, '.', '');
    $totalAmount = number_format($totalCents / 100, 2, '.', '');

    /*
    |--------------------------------------------------------------------------
    | SAVE ORDER
    |--------------------------------------------------------------------------
    */

    $orderStmt = $pdo->prepare(
        'INSERT INTO orders (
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
            notes
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
            "unpaid", "pending", ?
        )'
    );

    $orderStmt->execute([
        $customerUserId,
        $customerName,
        $customerPhone,
        $customerEmail,
        $orderType,
        $tableNumber,
        $deliveryAddress,
        $source,
        $subtotal,
        $deliveryFee,
        $totalAmount,
        $paymentMethod,
        $notes,
    ]);

    $orderId = (int) $pdo->lastInsertId();

    /*
    |--------------------------------------------------------------------------
    | SAVE ORDER ITEMS
    |--------------------------------------------------------------------------
    */

    $itemStmt = $pdo->prepare(
        'INSERT INTO order_items (
            order_id,
            menu_item_id,
            item_name,
            quantity,
            unit_price,
            subtotal
        ) VALUES (?, ?, ?, ?, ?, ?)'
    );

    foreach ($orderLines as $line) {
        $itemStmt->execute([
            $orderId,
            $line['menu_item_id'],
            $line['item_name'],
            $line['quantity'],
            $line['unit_price'],
            $line['subtotal'],
        ]);
    }

    // Commit the order and all its items together.
    $pdo->commit();

    orderResponse(201, [
        'success' => true,
        'message' => 'Order created successfully.',
        'order' => [
            'id' => $orderId,
            'source' => $source,
            'order_type' => $orderType,
            'subtotal' => $subtotal,
            'delivery_fee' => $deliveryFee,
            'total_amount' => $totalAmount,
            'payment_status' => 'unpaid',
            'order_status' => 'pending',
            'items' => $orderLines,
        ],
    ]);

} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log($e->getMessage());

    orderResponse(500, [
        'success' => false,
        'message' => 'Could not create the order. Please try again.',
    ]);
}