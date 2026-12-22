<?php

declare(strict_types=1);

require_once __DIR__ . '/config.php';

const MAX_ATTEMPTS_PER_EMAIL = 5;   // same email from the same IP
const MAX_ATTEMPTS_PER_IP    = 20;  // any email from one IP
const WINDOW_MINUTES         = 15;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function loginRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data, JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function loginFail(int $status, string $message): never
{
    loginRespond($status, ['success' => false, 'message' => $message]);
}

/**
 * Record administrator login security events.
 */
function recordAdminLoginEvent(PDO $pdo, string $action, int $adminId, string $description): void
{
    try {
        $stmt = $pdo->prepare(
            "INSERT INTO admin_activity_logs
                (admin_id, action, entity_type, entity_id, description, ip_address, user_agent)
             VALUES (?, ?, 'security', ?, ?, ?, ?)"
        );

        $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? null;

        $stmt->execute([
            $adminId,
            $action,
            $adminId,
            $description,
            $_SERVER['REMOTE_ADDR'] ?? null,
            $userAgent === null ? null : substr($userAgent, 0, 255),
        ]);
    } catch (Throwable $e) {
        error_log('Login audit failed: ' . $e->getMessage());
    }
}

/**
 * Count this attempt first, then check the limits.
 * This stops parallel requests from slipping past the check.
 */
function reserveLoginAttempt(PDO $pdo, string $email, string $ip): void
{
    $insert = $pdo->prepare('INSERT INTO login_attempts (email, ip_address) VALUES (?, ?)');
    $insert->execute([$email, $ip]);
    $attemptId = $pdo->lastInsertId();

    $count = $pdo->prepare(
        'SELECT COUNT(*) AS by_ip, COALESCE(SUM(email = ?), 0) AS by_email
         FROM login_attempts
         WHERE ip_address = ?
           AND attempted_at > NOW() - INTERVAL ' . WINDOW_MINUTES . ' MINUTE'
    );
    $count->execute([$email, $ip]);
    $totals = $count->fetch(PDO::FETCH_ASSOC);

    if (
        (int) $totals['by_email'] > MAX_ATTEMPTS_PER_EMAIL ||
        (int) $totals['by_ip'] > MAX_ATTEMPTS_PER_IP
    ) {
        // Blocked requests do not extend the lockout.
        $pdo->prepare('DELETE FROM login_attempts WHERE id = ?')->execute([$attemptId]);

        header('Retry-After: ' . (WINDOW_MINUTES * 60));
        loginFail(429, 'Too many login attempts. Please try again later.');
    }
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    loginFail(405, 'Use POST for login.');
}

if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
    loginFail(415, 'Send the request as application/json.');
}

$input = json_decode((string) file_get_contents('php://input', false, null, 0, 10000), true);

if (!is_array($input)) {
    loginFail(400, 'Invalid JSON request.');
}

$email    = $input['email'] ?? null;
$password = $input['password'] ?? null;

if (!is_string($email) || !is_string($password)) {
    loginFail(422, 'Enter a valid email and password.');
}

$email = strtolower(trim($email));

if (
    !filter_var($email, FILTER_VALIDATE_EMAIL) ||
    $password === '' ||
    strlen($password) > 1000 ||
    str_contains($password, "\0")
) {
    loginFail(422, 'Enter a valid email and password.');
}

$isHttps = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';

ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');

session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'httponly' => true,
    'secure'   => $isHttps,
    'samesite' => 'Lax',
]);

try {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';

    reserveLoginAttempt($pdo, $email, $ip);

    $stmt = $pdo->prepare(
        'SELECT id, name, email, password_hash, account_status, role
         FROM users
         WHERE email = ?
         LIMIT 1'
    );
    $stmt->execute([$email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($user) {
        $passwordOk = password_verify($password, (string) $user['password_hash']);
    } else {
        // Spend similar time so unknown emails are harder to detect.
        password_hash($password, PASSWORD_DEFAULT);
        $passwordOk = false;
    }

    $role    = strtolower(trim((string) ($user['role'] ?? 'customer')));
    $isAdmin = $role === 'admin';

    if (!$passwordOk) {
        if ($user && $isAdmin) {
            recordAdminLoginEvent($pdo, 'LOGIN_FAILED', (int) $user['id'], 'Incorrect administrator password.');
        }
        loginFail(401, 'Invalid email or password.');
    }

    if (($user['account_status'] ?? '') !== 'active') {
        if ($isAdmin) {
            recordAdminLoginEvent($pdo, 'LOGIN_BLOCKED', (int) $user['id'], 'Administrator login blocked: account inactive.');
        }
        loginFail(403, 'This account is inactive. Please contact the administrator.');
    }

    $userId = (int) $user['id'];

    // Upgrade old password hashes. A failure here must not block login.
    if (password_needs_rehash((string) $user['password_hash'], PASSWORD_DEFAULT)) {
        try {
            $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
                ->execute([password_hash($password, PASSWORD_DEFAULT), $userId]);
        } catch (Throwable $e) {
            error_log('Password rehash failed: ' . $e->getMessage());
        }
    }

    // Clear the counter after a successful login.
    $pdo->prepare('DELETE FROM login_attempts WHERE email = ? AND ip_address = ?')
        ->execute([$email, $ip]);

    // Occasionally remove old rows.
    if (random_int(1, 100) === 1) {
        $pdo->exec('DELETE FROM login_attempts WHERE attempted_at < NOW() - INTERVAL 1 DAY');
    }

    if (!session_start() || !session_regenerate_id(true)) {
        throw new RuntimeException('Could not start a secure session.');
    }

    $_SESSION['user_id']       = $userId;
    $_SESSION['role']          = $role;
    $_SESSION['login_time']    = time();
    $_SESSION['last_activity'] = time();

    if ($isAdmin) {
        recordAdminLoginEvent($pdo, 'LOGIN_SUCCESS', $userId, 'Administrator logged in successfully.');
    }

    loginRespond(200, [
        'success'     => true,
        'message'     => 'Login successful.',
        'redirect_to' => $isAdmin ? '/AdminDashboard' : '/',
        'user'        => [
            'id'       => $userId,
            'name'     => $user['name'],
            'email'    => $user['email'],
            'role'     => $role,
            'is_admin' => $isAdmin,
        ],
    ]);
} catch (Throwable $e) {
    error_log('Login error: ' . $e->getMessage());
    loginFail(500, 'Login failed. Please try again.');
}
