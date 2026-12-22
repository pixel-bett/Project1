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

function updateReservationRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');

    updateReservationRespond(405, [
        'success' => false,
        'message' => 'Use POST to update a reservation.',
    ]);
}

if (!isset($_SESSION['user_id'])) {
    updateReservationRespond(401, [
        'success' => false,
        'message' => 'Please log in first.',
    ]);
}

// Verify that the logged-in user is an administrator.
try {
    $adminStmt = $pdo->prepare(
        'SELECT role FROM users WHERE id = ? LIMIT 1'
    );

    $adminStmt->execute([(int) $_SESSION['user_id']]);
    $user = $adminStmt->fetch();

    if (!$user || $user['role'] !== 'admin') {
        updateReservationRespond(403, [
            'success' => false,
            'message' => 'Administrator access required.',
        ]);
    }
} catch (PDOException $e) {
    error_log($e->getMessage());

    updateReservationRespond(500, [
        'success' => false,
        'message' => 'Could not verify administrator access.',
    ]);
}

$input = json_decode(file_get_contents('php://input'), true);

if (!is_array($input)) {
    updateReservationRespond(400, [
        'success' => false,
        'message' => 'Invalid JSON request.',
    ]);
}

$reservationId = filter_var(
    $input['id'] ?? null,
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 1]]
);

$newStatus = $input['status'] ?? '';

$allowedStatuses = [
    'pending',
    'confirmed',
    'cancelled',
    'completed',
];

if ($reservationId === false || $reservationId === null) {
    updateReservationRespond(422, [
        'success' => false,
        'message' => 'A valid reservation ID is required.',
    ]);
}

if (!is_string($newStatus) || !in_array($newStatus, $allowedStatuses, true)) {
    updateReservationRespond(422, [
        'success' => false,
        'message' => 'Choose a valid reservation status.',
    ]);
}

try {
    $checkStmt = $pdo->prepare(
        'SELECT id, status FROM reservations WHERE id = ? LIMIT 1'
    );

    $checkStmt->execute([$reservationId]);
    $reservation = $checkStmt->fetch();

    if (!$reservation) {
        updateReservationRespond(404, [
            'success' => false,
            'message' => 'Reservation not found.',
        ]);
    }

    $previousStatus = (string) $reservation['status'];

    if ($previousStatus === $newStatus) {
        updateReservationRespond(200, [
            'success' => true,
            'message' => 'The reservation already has that status.',
            'status' => $newStatus,
        ]);
    }

    $updateStmt = $pdo->prepare(
        'UPDATE reservations SET status = ? WHERE id = ?'
    );

    $updateStmt->execute([$newStatus, $reservationId]);

    logAdminActivity(
        $pdo,
        'reservation_status_updated',
        'reservation',
        (int) $reservationId,
        "Reservation #{$reservationId} status changed from {$previousStatus} to {$newStatus}."
    );

    updateReservationRespond(200, [
        'success' => true,
        'message' => 'Reservation status updated successfully.',
        'id' => (int) $reservationId,
        'status' => $newStatus,
    ]);
} catch (PDOException $e) {
    error_log($e->getMessage());

    updateReservationRespond(500, [
        'success' => false,
        'message' => 'Could not update the reservation status.',
    ]);
}
