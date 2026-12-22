<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/slots.php';

header('Content-Type: application/json; charset=utf-8');

session_set_cookie_params([
    'httponly' => true,
    'secure' => false, // Localhost development only. Set true on HTTPS.
    'samesite' => 'Lax',
]);

session_start();

$slotLockName = null;

function respond(int $status, array $data): never
{
    global $pdo, $slotLockName;

    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }

    if ($slotLockName !== null && isset($pdo)) {
        try {
            $release = $pdo->prepare('SELECT RELEASE_LOCK(?)');
            $release->execute([$slotLockName]);
        } catch (Throwable $e) {
            error_log($e->getMessage());
        }

        $slotLockName = null;
    }

    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');

    respond(405, [
        'success' => false,
        'message' => 'Use POST for reservations.',
    ]);
}

if (!isset($_SESSION['user_id'])) {
    respond(401, [
        'success' => false,
        'message' => 'Please log in to make a reservation.',
    ]);
}

$userId = (int) $_SESSION['user_id'];

$input = json_decode(file_get_contents('php://input'), true);

if (!is_array($input)) {
    respond(400, [
        'success' => false,
        'message' => 'Invalid JSON request.',
    ]);
}

$name = trim((string) ($input['name'] ?? ''));
$phone = trim((string) ($input['phone'] ?? ''));
$email = strtolower(trim((string) ($input['email'] ?? '')));
$date = (string) ($input['date'] ?? '');
$time = trim((string) ($input['time'] ?? ''));
$party = filter_var($input['party'] ?? null, FILTER_VALIDATE_INT);
$seating = trim((string) ($input['seating'] ?? ''));
$notes = trim((string) ($input['notes'] ?? ''));

$allowedSeating = [
    'Dining room',
    'Fire counter',
    'Patio',
];

$maxPerAccountPerDay = 3;

$dateObj = DateTime::createFromFormat('!Y-m-d', $date);
$validDate = $dateObj !== false &&
    $dateObj->format('Y-m-d') === $date;

if ($name === '' || mb_strlen($name) > 100) {
    respond(422, [
        'success' => false,
        'message' => 'Enter a name (maximum 100 characters).',
    ]);
}

if (!preg_match('/^[\d\s()+-]{7,30}$/', $phone)) {
    respond(422, [
        'success' => false,
        'message' => 'Enter a valid phone number.',
    ]);
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 255) {
    respond(422, [
        'success' => false,
        'message' => 'Enter a valid email address.',
    ]);
}

if (!$validDate || $date < date('Y-m-d')) {
    respond(422, [
        'success' => false,
        'message' => 'Pick today or a later date.',
    ]);
}

if (!isOpenOn($date)) {
    respond(422, [
        'success' => false,
        'message' => 'We are closed on Sundays. Please pick Monday to Saturday.',
    ]);
}

if (!in_array($time, bookableTimes(), true)) {
    respond(422, [
        'success' => false,
        'message' => 'Choose an available time.',
    ]);
}

if ($party === false || $party === null || $party < 1 || $party > 8) {
    respond(422, [
        'success' => false,
        'message' => 'Parties of 9 or more should call us.',
    ]);
}

if (!in_array($seating, $allowedSeating, true)) {
    respond(422, [
        'success' => false,
        'message' => 'Choose a seating area.',
    ]);
}

if (mb_strlen($notes) > 500) {
    respond(422, [
        'success' => false,
        'message' => 'Notes are too long (500 characters max).',
    ]);
}

try {
    // Verify that the account still exists and is allowed to make reservations.
    $accountStmt = $pdo->prepare(
        'SELECT role, account_status
         FROM users
         WHERE id = ?
         LIMIT 1'
    );

    $accountStmt->execute([$userId]);
    $account = $accountStmt->fetch();

    if (!$account) {
        respond(401, [
            'success' => false,
            'message' => 'Your account could not be found. Please log in again.',
        ]);
    }

    if (
        $account['role'] === 'guest' &&
        $account['account_status'] !== 'active'
    ) {
        respond(403, [
            'success' => false,
            'message' => 'Your account is inactive. Please contact the administrator.',
        ]);
    }

    // Lock the requested booking slot.
    $slotLockName = 'ember_slot_' . substr(
        hash('sha256', $date . '|' . $time),
        0,
        48
    );

    $lockStmt = $pdo->prepare('SELECT GET_LOCK(?, 10)');
    $lockStmt->execute([$slotLockName]);

    if ((string) $lockStmt->fetchColumn() !== '1') {
        $slotLockName = null;

        respond(503, [
            'success' => false,
            'message' => 'That time is busy right now. Please try again.',
        ]);
    }

    $pdo->beginTransaction();

    // Prevent duplicate active reservations.
    $dup = $pdo->prepare(
        "SELECT id
         FROM reservations
         WHERE user_id = ?
           AND reservation_date = ?
           AND reservation_time = ?
           AND status IN ('pending', 'confirmed')
         LIMIT 1"
    );

    $dup->execute([$userId, $date, $time]);

    if ($dup->fetch()) {
        respond(409, [
            'success' => false,
            'message' => 'You already have a reservation for that time.',
        ]);
    }

    // Limit active reservations per account per day.
    $count = $pdo->prepare(
        "SELECT COUNT(*)
         FROM reservations
         WHERE user_id = ?
           AND reservation_date = ?
           AND status IN ('pending', 'confirmed')"
    );

    $count->execute([$userId, $date]);

    if ((int) $count->fetchColumn() >= $maxPerAccountPerDay) {
        respond(429, [
            'success' => false,
            'message' => 'Too many reservations for that day. Please call us.',
        ]);
    }

    // Calculate remaining slot capacity.
    $seats = $pdo->prepare(
        "SELECT COALESCE(SUM(party_size), 0)
         FROM reservations
         WHERE reservation_date = ?
           AND reservation_time = ?
           AND status IN ('pending', 'confirmed')"
    );

    $seats->execute([$date, $time]);

    $booked = (int) $seats->fetchColumn();
    $left = GUESTS_PER_SLOT - $booked;

    if ($party > $left) {
        $message = $left <= 0
            ? 'That time is fully booked. Please choose another.'
            : "Only {$left} seat(s) left at that time. Please choose another time or a smaller party.";

        respond(409, [
            'success' => false,
            'message' => $message,
        ]);
    }

    // Automatically confirm a successful reservation.
    $stmt = $pdo->prepare(
        "INSERT INTO reservations
            (
                user_id,
                name,
                phone,
                email,
                reservation_date,
                reservation_time,
                party_size,
                seating,
                notes,
                status
            )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')"
    );

    $stmt->execute([
        $userId,
        $name,
        $phone,
        $email,
        $date,
        $time,
        $party,
        $seating,
        $notes === '' ? null : $notes,
    ]);

    $newId = (int) $pdo->lastInsertId();

    $pdo->commit();

    respond(201, [
        'success' => true,
        'message' => 'Your reservation is confirmed.',
        'id' => $newId,
        'status' => 'confirmed',
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    respond(500, [
        'success' => false,
        'message' => 'Could not save the reservation. Please try again.',
    ]);
}