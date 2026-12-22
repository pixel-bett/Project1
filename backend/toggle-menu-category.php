<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

requireAdmin($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Only POST requests are allowed.',
    ]);
    exit;
}

$id = filter_input(INPUT_POST, 'id', FILTER_VALIDATE_INT);
$isActive = filter_input(INPUT_POST, 'is_active', FILTER_VALIDATE_INT);

if (!$id || $id < 1 || !in_array($isActive, [0, 1], true)) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => 'A valid category ID and status are required.',
    ]);
    exit;
}

try {
    $check = $pdo->prepare(
        'SELECT id FROM menu_categories WHERE id = :id LIMIT 1'
    );
    $check->execute(['id' => $id]);

    if (!$check->fetch()) {
        http_response_code(404);
        echo json_encode([
            'success' => false,
            'message' => 'Category not found.',
        ]);
        exit;
    }

    $stmt = $pdo->prepare(
        'UPDATE menu_categories
         SET is_active = :is_active
         WHERE id = :id'
    );

    $stmt->execute([
        'is_active' => $isActive,
        'id' => $id,
    ]);

    echo json_encode([
        'success' => true,
        'message' => $isActive === 1
            ? 'Category activated successfully.'
            : 'Category deactivated successfully.',
        'category' => [
            'id' => $id,
            'is_active' => (bool) $isActive,
        ],
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Could not update category status.',
    ]);
}