<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

session_set_cookie_params([
    'httponly' => true,
    'secure' => false, // Localhost development only. Use true on HTTPS.
    'samesite' => 'Lax',
]);

session_start();

function meRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

function meDestroySession(): void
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

// Only GET requests are allowed.
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');

    meRespond(405, [
        'success' => false,
        'message' => 'Use GET to check your login status.',
    ]);
}

// Check whether the user has a session.
if (!isset($_SESSION['user_id'])) {
    meRespond(401, [
        'success' => false,
        'message' => 'Not logged in.',
    ]);
}

try {
    $userId = (int) $_SESSION['user_id'];

    $stmt = $pdo->prepare(
        'SELECT id, name, email, role, account_status
         FROM users
         WHERE id = ?
         LIMIT 1'
    );

    $stmt->execute([$userId]);

    $user = $stmt->fetch();

    // The account may have been deleted.
    if (!$user) {
        meDestroySession();

        meRespond(401, [
            'success' => false,
            'message' => 'Not logged in.',
        ]);
    }

    // Deactivated customer accounts cannot keep using an existing session.
    // Administrator sessions are not affected by this check.
    if (
        $user['role'] === 'guest' &&
        $user['account_status'] !== 'active'
    ) {
        meDestroySession();

        meRespond(403, [
            'success' => false,
            'message' => 'Your account is inactive. Please contact the administrator.',
        ]);
    }

    meRespond(200, [
        'success' => true,
        'user' => [
            'id' => (int) $user['id'],
            'name' => $user['name'],
            'email' => $user['email'],
        ],
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    meRespond(500, [
        'success' => false,
        'message' => 'Could not verify your login status.',
    ]);
}
