<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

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
        'SELECT
            mc.id AS category_id,
            mc.name AS category_name,
            mc.description AS category_description,
            mi.id,
            mi.name,
            mi.description,
            mi.price,
            mi.image_url
         FROM menu_items AS mi
         INNER JOIN menu_categories AS mc
            ON mc.id = mi.category_id
         WHERE mi.is_available = 1
           AND mc.is_active = 1
         ORDER BY mc.sort_order ASC, mc.id ASC, mi.name ASC'
    );

    $categories = [];

    foreach ($stmt->fetchAll() as $row) {
        $categoryId = (int) $row['category_id'];

        if (!isset($categories[$categoryId])) {
            $categories[$categoryId] = [
                'id' => $categoryId,
                'name' => $row['category_name'],
                'description' => $row['category_description'],
                'items' => [],
            ];
        }

        $categories[$categoryId]['items'][] = [
            'id' => (int) $row['id'],
            'name' => $row['name'],
            'description' => $row['description'],
            'price' => (float) $row['price'],
            'image_url' => $row['image_url'],
        ];
    }

    echo json_encode([
        'success' => true,
        'message' => 'Menu retrieved successfully.',
        'categories' => array_values($categories),
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Could not retrieve the menu.',
    ]);
}
