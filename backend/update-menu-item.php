<?php

declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';
require_once __DIR__ . '/activity-log.php';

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
$categoryInput = $_POST['category_id'] ?? '';
$priceInput = $_POST['price'] ?? '';
$name = trim($_POST['name'] ?? '');
$description = trim($_POST['description'] ?? '');

if (
    filter_var($idInput, FILTER_VALIDATE_INT) === false ||
    filter_var($categoryInput, FILTER_VALIDATE_INT) === false ||
    $name === '' ||
    !is_numeric($priceInput)
) {
    menuRespond(422, [
        'success' => false,
        'message' => 'Item id, name, category and a valid price are required.',
    ]);
}

$id = (int) $idInput;
$categoryId = (int) $categoryInput;
$price = (float) $priceInput;

if ($price < 0 || $price > 99999999.99) {
    menuRespond(422, [
        'success' => false,
        'message' => 'Please enter a valid price.',
    ]);
}

if (strlen($name) > 150) {
    menuRespond(422, [
        'success' => false,
        'message' => 'The name is too long.',
    ]);
}

$isAvailable = ($_POST['is_available'] ?? '1') === '1' ? 1 : 0;

$uploadDirectory = __DIR__ . '/uploads/';
$newImagePath = null;
$savedImage = null;

try {
    // Find the existing menu item and its current details.
    $find = $pdo->prepare(
        'SELECT id, name, category_id, price, is_available, image_url
         FROM menu_items
         WHERE id = ?
         LIMIT 1'
    );

    $find->execute([$id]);
    $existingItem = $find->fetch(PDO::FETCH_ASSOC);

    if (!$existingItem) {
        menuRespond(404, [
            'success' => false,
            'message' => 'Menu item not found.',
        ]);
    }

    $oldImagePath = $existingItem['image_url'];

    // Check that the selected category exists.
    $check = $pdo->prepare(
        'SELECT id FROM menu_categories WHERE id = ? LIMIT 1'
    );

    $check->execute([$categoryId]);

    if (!$check->fetch()) {
        menuRespond(422, [
            'success' => false,
            'message' => 'The selected category does not exist.',
        ]);
    }

    // Process a replacement image only if one was selected.
    if (
        isset($_FILES['image']) &&
        $_FILES['image']['error'] !== UPLOAD_ERR_NO_FILE
    ) {
        $image = $_FILES['image'];

        if ($image['error'] !== UPLOAD_ERR_OK) {
            menuRespond(400, [
                'success' => false,
                'message' => 'The image upload failed.',
            ]);
        }

        if ($image['size'] > 5 * 1024 * 1024) {
            menuRespond(422, [
                'success' => false,
                'message' => 'The image must not exceed 5 MB.',
            ]);
        }

        if (!is_uploaded_file($image['tmp_name'])) {
            menuRespond(400, [
                'success' => false,
                'message' => 'Invalid uploaded file.',
            ]);
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mimeType = $finfo->file($image['tmp_name']);

        $allowedTypes = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
        ];

        if (
            !isset($allowedTypes[$mimeType]) ||
            getimagesize($image['tmp_name']) === false
        ) {
            menuRespond(422, [
                'success' => false,
                'message' => 'Only valid JPG, PNG and WebP images are allowed.',
            ]);
        }

        if (
            !is_dir($uploadDirectory) &&
            !mkdir($uploadDirectory, 0755, true)
        ) {
            menuRespond(500, [
                'success' => false,
                'message' => 'Unable to prepare the upload folder.',
            ]);
        }

        $filename = bin2hex(random_bytes(16)) . '.' . $allowedTypes[$mimeType];

        $savedImage = $uploadDirectory . $filename;

        if (!move_uploaded_file($image['tmp_name'], $savedImage)) {
            $savedImage = null;

            menuRespond(500, [
                'success' => false,
                'message' => 'Unable to save the uploaded image.',
            ]);
        }

        $newImagePath = 'uploads/' . $filename;
    }

    // Keep the old image if no replacement was uploaded.
    $imagePathToSave = $newImagePath ?? $oldImagePath;

    $stmt = $pdo->prepare(
        'UPDATE menu_items
         SET category_id = ?,
             name = ?,
             description = ?,
             price = ?,
             image_url = ?,
             is_available = ?
         WHERE id = ?'
    );

    $stmt->execute([
        $categoryId,
        $name,
        $description !== '' ? $description : null,
        $price,
        $imagePathToSave,
        $isAvailable,
        $id,
    ]);

    // Record the successful menu item update.
    $oldName = $existingItem['name'];
    $oldPrice = (float) $existingItem['price'];

    logAdminActivity(
        $pdo,
        'menu_item_updated',
        'menu_item',
        $id,
        "Updated menu item '{$oldName}' to '{$name}'. "
        . "Price: KSh {$oldPrice} to KSh {$price}. "
        . "Category: #{$existingItem['category_id']} to #{$categoryId}. "
        . "Availability: {$existingItem['is_available']} to {$isAvailable}."
    );

    // Delete the previous image only after the database update succeeds.
    if (
        $newImagePath !== null &&
        is_string($oldImagePath) &&
        preg_match(
            '/^uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/',
            $oldImagePath
        )
    ) {
        $oldImageFile = $uploadDirectory . basename($oldImagePath);

        if (is_file($oldImageFile)) {
            unlink($oldImageFile);
        }
    }

    menuRespond(200, [
        'success' => true,
        'message' => 'Menu item updated successfully.',
        'menu_item' => [
            'id' => $id,
            'category_id' => $categoryId,
            'name' => $name,
            'description' => $description,
            'price' => $price,
            'image_url' => $imagePathToSave,
            'is_available' => (bool) $isAvailable,
        ],
    ]);

} catch (Throwable $e) {
    // Remove the new upload if saving the database changes failed.
    if ($savedImage !== null && is_file($savedImage)) {
        unlink($savedImage);
    }

    error_log($e->getMessage());

    menuRespond(500, [
        'success' => false,
        'message' => 'Unable to update the menu item.',
    ]);
}