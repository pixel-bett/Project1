<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/slots.php';

header('Content-Type: application/json; charset=utf-8');

function availabilityRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');

    availabilityRespond(405, [
        'success' => false,
        'message' => 'Use GET for availability.',
    ]);
}

$date = trim((string) ($_GET['date'] ?? ''));

$dateObj = DateTime::createFromFormat('!Y-m-d', $date);

$validDate = $dateObj !== false &&
    $dateObj->format('Y-m-d') === $date;

if (!$validDate || $date < date('Y-m-d')) {
    availabilityRespond(422, [
        'success' => false,
        'message' => 'Pick today or a later date.',
    ]);
}

// Sundays are closed.
if (!isOpenOn($date)) {
    availabilityRespond(200, [
        'success' => true,
        'date' => $date,
        'closed' => true,
        'message' => 'We are closed on Sundays. Please pick Monday to Saturday.',
        'slots' => [],
    ]);
}

try {
    // Calculate guests already booked at each time.
    $stmt = $pdo->prepare(
        "SELECT
            reservation_time,
            COALESCE(SUM(party_size), 0) AS booked
         FROM reservations
         WHERE reservation_date = ?
           AND status IN ('pending', 'confirmed')
         GROUP BY reservation_time"
    );

    $stmt->execute([$date]);

    $booked = [];

    foreach ($stmt->fetchAll() as $row) {
        $booked[$row['reservation_time']] = (int) $row['booked'];
    }

    // Build the availability response.
    $slots = [];

    foreach (bookableTimes() as $time) {
        $remaining = max(
            0,
            GUESTS_PER_SLOT - ($booked[$time] ?? 0)
        );

        $slots[] = [
            'time' => $time,
            'remaining' => $remaining,
            'available' => $remaining > 0,
        ];
    }

    availabilityRespond(200, [
        'success' => true,
        'date' => $date,
        'closed' => false,
        'slots' => $slots,
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    availabilityRespond(500, [
        'success' => false,
        'message' => 'Could not load availability. Please try again.',
    ]);
}