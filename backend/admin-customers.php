<?php

declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function adminCustomersRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    adminCustomersRespond(405, [
        'success' => false,
        'message' => 'Use GET to retrieve customers.',
    ]);
}

requireAdmin($pdo);

try {
    $stmt = $pdo->query(
        "SELECT
            u.id,
            u.name,
            u.email,
            u.created_at,
            u.account_status,
            COUNT(r.id) AS reservation_count
         FROM users u
         LEFT JOIN reservations r ON r.user_id = u.id
         WHERE u.role = 'customer'
         GROUP BY
            u.id,
            u.name,
            u.email,
            u.created_at,
            u.account_status
         ORDER BY u.created_at DESC, u.id DESC"
    );

    adminCustomersRespond(200, [
        'success' => true,
        'customers' => $stmt->fetchAll(),
    ]);
} catch (PDOException $e) {
    error_log($e->getMessage());

    adminCustomersRespond(500, [
        'success' => false,
        'message' => 'Could not load customers.',
    ]);
}
