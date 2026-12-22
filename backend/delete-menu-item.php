<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

requireAdmin($pdo);

function menuRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    menuRespond(405, [
        'success' => false,
        'message' => 'Only POST requests are allowed.',
    ]);
}

$idInput = $_POST['id'] ?? '';

if (filter_var($idInput, FILTER_VALIDATE_INT) === false) {
    menuRespond(422, [
        'success' => false,
        'message' => 'A valid menu item id is required.',
    ]);
}

$id = (int) $idInput;

try {
    $find = $pdo->prepare('SELECT id, image_url FROM menu_items WHERE id = ? LIMIT 1');
    $find->execute([$id]);
    $item = $find->fetch();

    if (!$item) {
        menuRespond(404, [
            'success' => false,
            'message' => 'Menu item not found.',
        ]);
    }

    $delete = $pdo->prepare('DELETE FROM menu_items WHERE id = ?');
    $delete->execute([$id]);

    // Remove the image file too, but only if it is inside our uploads folder.
    if (!empty($item['image_url'])) {
        $file = __DIR__ . '/uploads/' . basename($item['image_url']);

        if (str_starts_with($item['image_url'], 'uploads/') && is_file($file)) {
            unlink($file);
        }
    }

    menuRespond(200, [
        'success' => true,
        'message' => 'Menu item deleted successfully.',
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    menuRespond(500, [
        'success' => false,
        'message' => 'Unable to delete the menu item.',
    ]);
}
