<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

/** @var PDO $pdo Initialized by config.php. */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

session_set_cookie_params([
    'httponly' => true,
    'secure' => false, // Localhost development only. Set to true on HTTPS.
    'samesite' => 'Lax',
]);

session_start();

function myReservationsRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

function myReservationsDestroySession(): void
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

// Check that the user is logged in.
if (!isset($_SESSION['user_id'])) {
    myReservationsRespond(401, [
        'success' => false,
        'message' => 'Please log in to see your reservations.',
    ]);
}

try {
    $userId = (int) $_SESSION['user_id'];

    // Verify the account still exists and is active.
    $accountStmt = $pdo->prepare(
        'SELECT role, account_status
         FROM users
         WHERE id = ?
         LIMIT 1'
    );

    $accountStmt->execute([$userId]);
    $account = $accountStmt->fetch();

    if (!$account) {
        myReservationsDestroySession();

        myReservationsRespond(401, [
            'success' => false,
            'message' => 'Your account could not be found. Please log in again.',
        ]);
    }

    // Block inactive customer accounts.
    if (
        $account['role'] === 'guest' &&
        $account['account_status'] !== 'active'
    ) {
        myReservationsDestroySession();

        myReservationsRespond(403, [
            'success' => false,
            'message' => 'Your account is inactive. Please contact the administrator.',
        ]);
    }

    // Retrieve only reservations belonging to the logged-in user.
    $stmt = $pdo->prepare(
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
            status
         FROM reservations
         WHERE user_id = ?
         ORDER BY reservation_date DESC, reservation_time DESC, id DESC'
    );

    $stmt->execute([$userId]);

    $reservations = $stmt->fetchAll();

    myReservationsRespond(200, [
        'success' => true,
        'reservations' => $reservations,
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    myReservationsRespond(500, [
        'success' => false,
        'message' => 'Could not load your reservations. Please try again.',
    ]);
}