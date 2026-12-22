<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

requireAdmin($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Only GET requests are allowed.',
    ]);
    exit;
}

try {
    $stmt = $pdo->query(
        'SELECT id, name, description, sort_order, is_active
         FROM menu_categories
         ORDER BY sort_order ASC, id ASC'
    );

    $categories = $stmt->fetchAll();

    foreach ($categories as &$category) {
        $category['id'] = (int) $category['id'];
        $category['sort_order'] = (int) $category['sort_order'];
        $category['is_active'] = (bool) $category['is_active'];
    }
    unset($category);

    echo json_encode([
        'success' => true,
        'message' => 'Categories retrieved successfully.',
        'categories' => $categories,
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Could not retrieve categories.',
    ]);
}
