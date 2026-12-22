<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/slots.php';

header('Content-Type: application/json; charset=utf-8');

session_set_cookie_params([
    'httponly' => true,
    'secure' => false, // Localhost development only
    'samesite' => 'Lax',
]);

session_start();

$slotLocks = [];

function editRespond(int $status, array $data): never
{
    global $pdo, $slotLocks;

    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }

    foreach (array_reverse($slotLocks) as $lockName) {
        try {
            $stmt = $pdo->prepare('SELECT RELEASE_LOCK(?)');
            $stmt->execute([$lockName]);
        } catch (Throwable $e) {
            error_log($e->getMessage());
        }
    }

    $slotLocks = [];

    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    editRespond(405, [
        'success' => false,
        'message' => 'Use POST to edit a reservation.',
    ]);
}

if (!isset($_SESSION['user_id'])) {
    editRespond(401, [
        'success' => false,
        'message' => 'Please log in to edit a reservation.',
    ]);
}

$input = json_decode(file_get_contents('php://input'), true);

if (!is_array($input)) {
    editRespond(400, [
        'success' => false,
        'message' => 'Invalid JSON request.',
    ]);
}

$id = filter_var($input['id'] ?? null, FILTER_VALIDATE_INT);
$name = trim((string) ($input['name'] ?? ''));
$phone = trim((string) ($input['phone'] ?? ''));
$email = strtolower(trim((string) ($input['email'] ?? '')));
$date = (string) ($input['date'] ?? '');
$time = trim((string) ($input['time'] ?? ''));
$party = filter_var($input['party'] ?? null, FILTER_VALIDATE_INT);
$seating = trim((string) ($input['seating'] ?? ''));
$notes = trim((string) ($input['notes'] ?? ''));
$userId = (int) $_SESSION['user_id'];

if ($id === false || $id === null || $id < 1) {
    editRespond(422, [
        'success' => false,
        'message' => 'Invalid reservation.',
    ]);
}

$dateObj = DateTime::createFromFormat('!Y-m-d', $date);
$validDate = $dateObj !== false && $dateObj->format('Y-m-d') === $date;

$allowedSeating = ['Dining room', 'Fire counter', 'Patio'];
$maxPerDay = 3;

if ($name === '' || mb_strlen($name) > 100) {
    editRespond(422, [
        'success' => false,
        'message' => 'Enter a name (maximum 100 characters).',
    ]);
}

if (!preg_match('/^[\d\s()+-]{7,30}$/', $phone)) {
    editRespond(422, [
        'success' => false,
        'message' => 'Enter a valid phone number.',
    ]);
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 255) {
    editRespond(422, [
        'success' => false,
        'message' => 'Enter a valid email address.',
    ]);
}

if (!$validDate || $date < date('Y-m-d')) {
    editRespond(422, [
        'success' => false,
        'message' => 'Pick today or a later date.',
    ]);
}

if (!isOpenOn($date)) {
    editRespond(422, [
        'success' => false,
        'message' => 'We are closed on Sundays. Choose Monday to Saturday.',
    ]);
}

if (!in_array($time, bookableTimes(), true)) {
    editRespond(422, [
        'success' => false,
        'message' => 'Choose a valid booking time.',
    ]);
}

if ($party === false || $party === null || $party < 1 || $party > 8) {
    editRespond(422, [
        'success' => false,
        'message' => 'Party size must be between 1 and 8 guests.',
    ]);
}

if (!in_array($seating, $allowedSeating, true)) {
    editRespond(422, [
        'success' => false,
        'message' => 'Choose a valid seating area.',
    ]);
}

if (mb_strlen($notes) > 500) {
    editRespond(422, [
        'success' => false,
        'message' => 'Notes must be 500 characters or fewer.',
    ]);
}

try {
    $find = $pdo->prepare(
        "SELECT id, reservation_date, reservation_time, status
         FROM reservations
         WHERE id = ? AND user_id = ?
         LIMIT 1"
    );

    $find->execute([$id, $userId]);
    $existing = $find->fetch();

    if (!$existing) {
        editRespond(404, [
            'success' => false,
            'message' => 'Reservation not found.',
        ]);
    }

    if (
        !in_array($existing['status'], ['pending', 'confirmed'], true) ||
        $existing['reservation_date'] < date('Y-m-d')
    ) {
        editRespond(409, [
            'success' => false,
            'message' => 'Only future pending or confirmed reservations can be edited.',
        ]);
    }

    $slotKeys = array_unique([
        $existing['reservation_date'] . '|' . $existing['reservation_time'],
        $date . '|' . $time,
    ]);

    sort($slotKeys, SORT_STRING);

    foreach ($slotKeys as $key) {
        $lockName = 'ember_slot_' . substr(hash('sha256', $key), 0, 48);

        $lock = $pdo->prepare('SELECT GET_LOCK(?, 10)');
        $lock->execute([$lockName]);

        if ((string) $lock->fetchColumn() !== '1') {
            editRespond(503, [
                'success' => false,
                'message' => 'The booking time is busy. Please try again.',
            ]);
        }

        $slotLocks[] = $lockName;
    }

    $pdo->beginTransaction();

    $check = $pdo->prepare(
        "SELECT id, reservation_date, reservation_time, status
         FROM reservations
         WHERE id = ? AND user_id = ?
         FOR UPDATE"
    );

    $check->execute([$id, $userId]);
    $current = $check->fetch();

    if (
        !$current ||
        !in_array($current['status'], ['pending', 'confirmed'], true) ||
        $current['reservation_date'] < date('Y-m-d')
    ) {
        editRespond(409, [
            'success' => false,
            'message' => 'This reservation is no longer eligible for editing.',
        ]);
    }

    $duplicate = $pdo->prepare(
        "SELECT id
         FROM reservations
         WHERE user_id = ?
           AND reservation_date = ?
           AND reservation_time = ?
           AND status IN ('pending', 'confirmed')
           AND id <> ?
         LIMIT 1"
    );

    $duplicate->execute([$userId, $date, $time, $id]);

    if ($duplicate->fetch()) {
        editRespond(409, [
            'success' => false,
            'message' => 'You already have another reservation at that time.',
        ]);
    }

    $dayCount = $pdo->prepare(
        "SELECT COUNT(*)
         FROM reservations
         WHERE user_id = ?
           AND reservation_date = ?
           AND status IN ('pending', 'confirmed')
           AND id <> ?"
    );

    $dayCount->execute([$userId, $date, $id]);

    if ((int) $dayCount->fetchColumn() >= $maxPerDay) {
        editRespond(429, [
            'success' => false,
            'message' => 'You already have the maximum number of reservations for that day.',
        ]);
    }

    $capacity = $pdo->prepare(
        "SELECT COALESCE(SUM(party_size), 0)
         FROM reservations
         WHERE reservation_date = ?
           AND reservation_time = ?
           AND status IN ('pending', 'confirmed')
           AND id <> ?"
    );

    $capacity->execute([$date, $time, $id]);

    $booked = (int) $capacity->fetchColumn();
    $remaining = GUESTS_PER_SLOT - $booked;

    if ($party > $remaining) {
        editRespond(409, [
            'success' => false,
            'message' => $remaining <= 0
                ? 'That time is fully booked. Please choose another.'
                : "Only {$remaining} seat(s) remain at that time.",
        ]);
    }

    $update = $pdo->prepare(
        "UPDATE reservations
         SET name = ?,
             phone = ?,
             email = ?,
             reservation_date = ?,
             reservation_time = ?,
             party_size = ?,
             seating = ?,
             notes = ?
         WHERE id = ? AND user_id = ?
           AND status IN ('pending', 'confirmed')"
    );

    $update->execute([
        $name,
        $phone,
        $email,
        $date,
        $time,
        $party,
        $seating,
        $notes === '' ? null : $notes,
        $id,
        $userId,
    ]);

    $pdo->commit();

    editRespond(200, [
        'success' => true,
        'message' => 'Your reservation has been updated.',
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    editRespond(500, [
        'success' => false,
        'message' => 'Could not update the reservation. Please try again.',
    ]);
}