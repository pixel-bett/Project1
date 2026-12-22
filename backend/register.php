<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');

function registerRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

// Only POST requests are allowed.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');

    registerRespond(405, [
        'success' => false,
        'message' => 'Use POST for registration.',
    ]);
}

// Read JSON input.
$input = json_decode(file_get_contents('php://input'), true);

if (!is_array($input)) {
    registerRespond(400, [
        'success' => false,
        'message' => 'Invalid JSON request.',
    ]);
}

// Get and clean the submitted information.
$name = trim((string) ($input['name'] ?? ''));
$email = strtolower(trim((string) ($input['email'] ?? '')));
$password = (string) ($input['password'] ?? '');

// Validate name.
if ($name === '' || strlen($name) > 100) {
    registerRespond(422, [
        'success' => false,
        'message' => 'Enter a name of up to 100 characters.',
    ]);
}

// Validate email.
if (
    !filter_var($email, FILTER_VALIDATE_EMAIL) ||
    strlen($email) > 255
) {
    registerRespond(422, [
        'success' => false,
        'message' => 'Enter a valid email address.',
    ]);
}

// Validate password.
if (strlen($password) < 8) {
    registerRespond(422, [
        'success' => false,
        'message' => 'Password must be at least 8 characters.',
    ]);
}

if (strlen($password) > 72) {
    registerRespond(422, [
        'success' => false,
        'message' => 'Password must be no longer than 72 bytes.',
    ]);
}

try {
    // Check whether the email is already registered.
    $check = $pdo->prepare(
        'SELECT id FROM users WHERE email = ? LIMIT 1'
    );

    $check->execute([$email]);

    if ($check->fetch()) {
        registerRespond(409, [
            'success' => false,
            'message' => 'An account with this email already exists.',
        ]);
    }

    // Hash the password before storing it.
    $passwordHash = password_hash($password, PASSWORD_DEFAULT);

    if ($passwordHash === false) {
        throw new RuntimeException('Password hashing failed.');
    }

    // Create the customer account.
    $insert = $pdo->prepare(
        'INSERT INTO users (name, email, password_hash)
         VALUES (?, ?, ?)'
    );

    $insert->execute([
        $name,
        $email,
        $passwordHash,
    ]);

    registerRespond(201, [
        'success' => true,
        'message' => 'Account created successfully.',
        'user' => [
            'id' => (int) $pdo->lastInsertId(),
            'name' => $name,
            'email' => $email,
        ],
    ]);

} catch (PDOException $e) {
    error_log($e->getMessage());

    // Handle duplicate email errors.
    if ($e->getCode() === '23000') {
        registerRespond(409, [
            'success' => false,
            'message' => 'An account with this email already exists.',
        ]);
    }

    registerRespond(500, [
        'success' => false,
        'message' => 'Registration failed. Please try again.',
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    registerRespond(500, [
        'success' => false,
        'message' => 'Registration failed. Please try again.',
    ]);
}