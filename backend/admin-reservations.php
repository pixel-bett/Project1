<?php

declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function adminReservationsRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    adminReservationsRespond(405, [
        'success' => false,
        'message' => 'Use GET to retrieve reservations.',
    ]);
}

requireAdmin($pdo);

try {
    $stmt = $pdo->query(
        'SELECT
            id,
            user_id,
            name,
            phone,
            email,
            reservation_date,
            reservation_time,
            party_size,
            seating,
            notes,
            status,
            created_at
         FROM reservations
         ORDER BY reservation_date DESC, reservation_time DESC, id DESC'
    );

    adminReservationsRespond(200, [
        'success' => true,
        'reservations' => $stmt->fetchAll(),
    ]);
} catch (PDOException $e) {
    error_log($e->getMessage());

    adminReservationsRespond(500, [
        'success' => false,
        'message' => 'Could not load reservations.',
    ]);
}
