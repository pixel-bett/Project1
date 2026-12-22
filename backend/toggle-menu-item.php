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
$availableInput = $_POST['is_available'] ?? '';

if (
    filter_var($idInput, FILTER_VALIDATE_INT) === false ||
    !in_array($availableInput, ['0', '1'], true)
) {
    menuRespond(422, [
        'success' => false,
        'message' => 'A valid item id and is_available (0 or 1) are required.',
    ]);
}

$id = (int) $idInput;
$isAvailable = (int) $availableInput;

try {
    $find = $pdo->prepare('SELECT id FROM menu_items WHERE id = ? LIMIT 1');
    $find->execute([$id]);

    if (!$find->fetch()) {
        menuRespond(404, [
            'success' => false,
            'message' => 'Menu item not found.',
        ]);
    }

    $stmt = $pdo->prepare('UPDATE menu_items SET is_available = ? WHERE id = ?');
    $stmt->execute([$isAvailable, $id]);

    menuRespond(200, [
        'success' => true,
        'message' => $isAvailable === 1
            ? 'Menu item enabled.'
            : 'Menu item disabled.',
        'menu_item' => [
            'id' => $id,
            'is_available' => (bool) $isAvailable,
        ],
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    menuRespond(500, [
        'success' => false,
        'message' => 'Unable to update the menu item.',
    ]);
}