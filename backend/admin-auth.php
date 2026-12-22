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

function adminRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if (!isset($_SESSION['user_id'])) {
    adminRespond(401, [
        'success' => false,
        'message' => 'Please log in first.',
    ]);
}

try {
    $stmt = $pdo->prepare(
        'SELECT id, name, email, role
         FROM users
         WHERE id = ?
         LIMIT 1'
    );

    $stmt->execute([
        (int) $_SESSION['user_id'],
    ]);

    $user = $stmt->fetch();

    if (!$user) {
        $_SESSION = [];
        session_destroy();

        adminRespond(401, [
            'success' => false,
            'message' => 'Your session is invalid. Please log in again.',
        ]);
    }

    if ($user['role'] !== 'admin') {
        adminRespond(403, [
            'success' => false,
            'message' => 'Administrator access required.',
        ]);
    }

    adminRespond(200, [
        'success' => true,
        'message' => 'Administrator access verified.',
        'admin' => [
            'id' => (int) $user['id'],
            'name' => $user['name'],
            'email' => $user['email'],
            'role' => $user['role'],
        ],
    ]);
} catch (Throwable $e) {
    error_log($e->getMessage());

    adminRespond(500, [
        'success' => false,
        'message' => 'Unable to verify administrator access.',
    ]);
}
