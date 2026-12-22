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

function logoutRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

// Only POST requests are allowed.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');

    logoutRespond(405, [
        'success' => false,
        'message' => 'Use POST to log out.',
    ]);
}

// Clear all session data.
$_SESSION = [];

// Expire the session cookie.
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

// Destroy the server-side session.
session_destroy();

logoutRespond(200, [
    'success' => true,
    'message' => 'Logged out successfully.',
]);