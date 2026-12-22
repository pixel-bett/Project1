<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

// Stops with 401 or 403 if the user is not an administrator.
requireAdmin($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Method not allowed.',
    ]);
    exit;
}

try {
    $stmt = $pdo->query(
        'SELECT
            mi.id,
            mi.category_id,
            mc.name AS category,
            mi.name,
            mi.description,
            mi.price,
            mi.image_url,
            mi.is_available,
            mi.created_at,
            mi.updated_at
         FROM menu_items AS mi
         LEFT JOIN menu_categories AS mc
            ON mc.id = mi.category_id
         ORDER BY mi.created_at DESC'
    );

    $items = $stmt->fetchAll();

    foreach ($items as &$item) {
        $item['id'] = (int) $item['id'];
        $item['category_id'] = (int) $item['category_id'];
        $item['price'] = (float) $item['price'];
        $item['is_available'] = (bool) $item['is_available'];
    }
    unset($item);

    echo json_encode([
        'success' => true,
        'message' => 'Menu items retrieved successfully.',
        'menu_items' => $items,
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Could not retrieve menu items.',
    ]);
}
