<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

session_set_cookie_params([
    'httponly' => true,
    'secure' => false, // Localhost development only
    'samesite' => 'Lax',
]);

session_start();

function cancelRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

function cancelDestroySession(): void
{
    $_SESSION = [];

    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();

        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $params['path'],
            'domain' => $params['domain'],
            'secure' => $params['secure'],
            'httponly' => $params['httponly'],
            'samesite' => $params['samesite'],
        ]);
    }

    session_destroy();
}

// Only POST requests are allowed.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');

    cancelRespond(405, [
        'success' => false,
        'message' => 'Use POST to cancel a reservation.',
    ]);
}

// Confirm the user is logged in.
if (!isset($_SESSION['user_id'])) {
    cancelRespond(401, [
        'success' => false,
        'message' => 'Please log in to cancel a reservation.',
    ]);
}

$userId = (int) $_SESSION['user_id'];

// Read and validate JSON input.
$input = json_decode(file_get_contents('php://input'), true);

if (!is_array($input)) {
    cancelRespond(400, [
        'success' => false,
        'message' => 'Invalid JSON request.',
    ]);
}

$id = filter_var(
    $input['id'] ?? null,
    FILTER_VALIDATE_INT
);

if ($id === false || $id === null || $id < 1) {
    cancelRespond(422, [
        'success' => false,
        'message' => 'Invalid reservation ID.',
    ]);
}

try {
    // Verify that the account still exists and is active.
    $accountStmt = $pdo->prepare(
        'SELECT role, account_status
         FROM users
         WHERE id = ?
         LIMIT 1'
    );

    $accountStmt->execute([$userId]);
    $account = $accountStmt->fetch();

    if (!$account) {
        cancelDestroySession();

        cancelRespond(401, [
            'success' => false,
            'message' => 'Your account could not be found. Please log in again.',
        ]);
    }

    // Prevent inactive customers from cancelling reservations.
    if (
        $account['role'] === 'guest' &&
        $account['account_status'] !== 'active'
    ) {
        cancelDestroySession();

        cancelRespond(403, [
            'success' => false,
            'message' => 'Your account is inactive. Please contact the administrator.',
        ]);
    }

    // Cancel only the logged-in user's eligible future reservation.
    $stmt = $pdo->prepare(
        "UPDATE reservations
         SET status = 'cancelled'
         WHERE id = ?
           AND user_id = ?
           AND reservation_date >= CURDATE()
           AND status IN ('pending', 'confirmed')"
    );

    $stmt->execute([
        $id,
        $userId,
    ]);

    if ($stmt->rowCount() !== 1) {
        cancelRespond(404, [
            'success' => false,
            'message' => 'Reservation not found, already cancelled, or not eligible for cancellation.',
        ]);
    }

    cancelRespond(200, [
        'success' => true,
        'message' => 'Reservation cancelled successfully.',
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    cancelRespond(500, [
        'success' => false,
        'message' => 'Could not cancel the reservation. Please try again.',
    ]);
}