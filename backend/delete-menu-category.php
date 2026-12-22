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

if (!$id || $id < 1) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => 'A valid category ID is required.',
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

    $items = $pdo->prepare(
        'SELECT COUNT(*) FROM menu_items WHERE category_id = :id'
    );
    $items->execute(['id' => $id]);

    if ((int) $items->fetchColumn() > 0) {
        http_response_code(409);
        echo json_encode([
            'success' => false,
            'message' => 'This category contains menu items. Move or remove those items before deleting the category.',
        ]);
        exit;
    }

    $delete = $pdo->prepare(
        'DELETE FROM menu_categories WHERE id = :id'
    );
    $delete->execute(['id' => $id]);

    echo json_encode([
        'success' => true,
        'message' => 'Category deleted successfully.',
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Could not delete category.',
    ]);
}