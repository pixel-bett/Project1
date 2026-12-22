<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/activity-log.php';

header('Content-Type: application/json; charset=utf-8');

session_set_cookie_params([
    'httponly' => true,
    'secure' => false, // Localhost development only.
    'samesite' => 'Lax',
]);

session_start();

function updateCustomerStatusRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

// Only POST requests are accepted.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');

    updateCustomerStatusRespond(405, [
        'success' => false,
        'message' => 'Use POST to update customer status.',
    ]);
}

// Check login.
if (!isset($_SESSION['user_id'])) {
    updateCustomerStatusRespond(401, [
        'success' => false,
        'message' => 'Please log in first.',
    ]);
}

// Read JSON input.
$input = json_decode(file_get_contents('php://input'), true);

if (!is_array($input)) {
    updateCustomerStatusRespond(400, [
        'success' => false,
        'message' => 'Invalid JSON request.',
    ]);
}

$customerId = filter_var(
    $input['customer_id'] ?? null,
    FILTER_VALIDATE_INT
);

$newStatus = $input['account_status'] ?? '';

if (!$customerId || $customerId < 1) {
    updateCustomerStatusRespond(422, [
        'success' => false,
        'message' => 'A valid customer ID is required.',
    ]);
}

if (!in_array($newStatus, ['active', 'inactive'], true)) {
    updateCustomerStatusRespond(422, [
        'success' => false,
        'message' => 'Choose a valid account status.',
    ]);
}

try {
    // Verify administrator access.
    $adminStmt = $pdo->prepare(
        'SELECT role FROM users WHERE id = ? LIMIT 1'
    );

    $adminStmt->execute([(int) $_SESSION['user_id']]);
    $admin = $adminStmt->fetch();

    if (!$admin || $admin['role'] !== 'admin') {
        updateCustomerStatusRespond(403, [
            'success' => false,
            'message' => 'Administrator access required.',
        ]);
    }

    // Only customer accounts can be updated.
    $customerStmt = $pdo->prepare(
        "SELECT id, account_status FROM users
         WHERE id = ? AND role = 'customer'
         LIMIT 1"
    );

    $customerStmt->execute([$customerId]);
    $customer = $customerStmt->fetch();

    if (!$customer) {
        updateCustomerStatusRespond(404, [
            'success' => false,
            'message' => 'Customer account not found.',
        ]);
    }

    $previousStatus = $customer['account_status'];

    // Update the account status.
    $updateStmt = $pdo->prepare(
        'UPDATE users
         SET account_status = ?
         WHERE id = ? AND role = ?'
    );

    $updateStmt->execute([
        $newStatus,
        $customerId,
        'customer',
    ]);

    // Log only actual status changes.
    if ($previousStatus !== $newStatus) {
        logAdminActivity(
            $pdo,
            'customer_status_updated',
            'customer',
            (int) $customerId,
            "Customer #{$customerId} account status changed from {$previousStatus} to {$newStatus}."
        );
    }

    updateCustomerStatusRespond(200, [
        'success' => true,
        'message' => $newStatus === 'active'
            ? 'Customer account reactivated successfully.'
            : 'Customer account deactivated successfully.',
        'customer_id' => (int) $customerId,
        'account_status' => $newStatus,
    ]);

} catch (PDOException $e) {
    error_log($e->getMessage());

    updateCustomerStatusRespond(500, [
        'success' => false,
        'message' => 'Could not update customer account status.',
    ]);
}