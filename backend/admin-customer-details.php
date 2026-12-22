<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');

session_set_cookie_params([
    'httponly' => true,
    'secure' => false,
    'samesite' => 'Lax',
]);

session_start();

function adminCustomerDetailsRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');

    adminCustomerDetailsRespond(405, [
        'success' => false,
        'message' => 'Use GET to retrieve customer details.',
    ]);
}

if (!isset($_SESSION['user_id'])) {
    adminCustomerDetailsRespond(401, [
        'success' => false,
        'message' => 'Please log in first.',
    ]);
}

try {
    // Verify administrator access
    $adminStmt = $pdo->prepare(
        'SELECT role FROM users WHERE id = ? LIMIT 1'
    );

    $adminStmt->execute([(int) $_SESSION['user_id']]);
    $admin = $adminStmt->fetch();

    if (!$admin || $admin['role'] !== 'admin') {
        adminCustomerDetailsRespond(403, [
            'success' => false,
            'message' => 'Administrator access required.',
        ]);
    }

    // Get the customer ID from the URL
    $customerId = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT);

    if (!$customerId || $customerId < 1) {
        adminCustomerDetailsRespond(400, [
            'success' => false,
            'message' => 'A valid customer ID is required.',
        ]);
    }

    // Retrieve customer account details
    $customerStmt = $pdo->prepare(
        "SELECT
            id,
            name,
            email,
            created_at
         FROM users
         WHERE id = ? AND role = 'customer'
         LIMIT 1"
    );

    $customerStmt->execute([$customerId]);
    $customer = $customerStmt->fetch();

    if (!$customer) {
        adminCustomerDetailsRespond(404, [
            'success' => false,
            'message' => 'Customer account not found.',
        ]);
    }

    // Retrieve this customer's reservation history
    $reservationStmt = $pdo->prepare(
        'SELECT
            id,
            name,
            phone,
            email,
            reservation_date,
            reservation_time,
            party_size,
            seating,
            notes,
            status,
            created_at
         FROM reservations
         WHERE user_id = ?
         ORDER BY reservation_date DESC, reservation_time DESC, id DESC'
    );

    $reservationStmt->execute([$customerId]);
    $reservations = $reservationStmt->fetchAll();

    adminCustomerDetailsRespond(200, [
        'success' => true,
        'customer' => $customer,
        'reservations' => $reservations,
        'reservation_count' => count($reservations),
    ]);

} catch (PDOException $e) {
    error_log($e->getMessage());

    adminCustomerDetailsRespond(500, [
        'success' => false,
        'message' => 'Could not load customer details.',
    ]);
}