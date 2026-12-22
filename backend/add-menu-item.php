<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';
require_once __DIR__ . '/activity-log.php';

header('Content-Type: application/json; charset=utf-8');

requireAdmin($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Only POST requests are allowed.',
    ]);
    exit;
}

$name = trim($_POST['name'] ?? '');
$description = trim($_POST['description'] ?? '');
$categoryInput = $_POST['category_id'] ?? '';
$priceInput = $_POST['price'] ?? '';

if (
    $name === '' ||
    filter_var($categoryInput, FILTER_VALIDATE_INT) === false ||
    !is_numeric($priceInput)
) {
    http_response_code(422);
    echo json_encode([
        'success' => false,
        'message' => 'Name, category and a valid price are required.',
    ]);
    exit;
}

$categoryId = (int) $categoryInput;
$price = (float) $priceInput;

if ($price < 0 || $price > 99999999.99) {
    http_response_code(422);
    echo json_encode([
        'success' => false,
        'message' => 'Please enter a valid price.',
    ]);
    exit;
}

if (strlen($name) > 150) {
    http_response_code(422);
    echo json_encode([
        'success' => false,
        'message' => 'The name is too long.',
    ]);
    exit;
}

// Make sure the category really exists.
try {
    $check = $pdo->prepare(
        'SELECT id FROM menu_categories WHERE id = ? LIMIT 1'
    );

    $check->execute([$categoryId]);

    if (!$check->fetch()) {
        http_response_code(422);
        echo json_encode([
            'success' => false,
            'message' => 'The selected category does not exist.',
        ]);
        exit;
    }
} catch (Throwable $e) {
    error_log($e->getMessage());

    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Unable to check the category.',
    ]);
    exit;
}

$isAvailable = ($_POST['is_available'] ?? '1') === '1' ? 1 : 0;

$uploadDirectory = __DIR__ . '/uploads/';
$imagePath = null;
$savedImage = null;

if (
    isset($_FILES['image']) &&
    $_FILES['image']['error'] !== UPLOAD_ERR_NO_FILE
) {
    $image = $_FILES['image'];

    if ($image['error'] !== UPLOAD_ERR_OK) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'The image upload failed.',
        ]);
        exit;
    }

    if ($image['size'] > 5 * 1024 * 1024) {
        http_response_code(422);
        echo json_encode([
            'success' => false,
            'message' => 'The image must not exceed 5 MB.',
        ]);
        exit;
    }

    if (!is_uploaded_file($image['tmp_name'])) {
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Invalid uploaded file.',
        ]);
        exit;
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
        http_response_code(422);
        echo json_encode([
            'success' => false,
            'message' => 'Only valid JPG, PNG and WebP images are allowed.',
        ]);
        exit;
    }

    if (
        !is_dir($uploadDirectory) &&
        !mkdir($uploadDirectory, 0755, true)
    ) {
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Unable to prepare the upload folder.',
        ]);
        exit;
    }

    $filename = bin2hex(random_bytes(16)) . '.' . $allowedTypes[$mimeType];
    $savedImage = $uploadDirectory . $filename;

    if (!move_uploaded_file($image['tmp_name'], $savedImage)) {
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Unable to save the uploaded image.',
        ]);
        exit;
    }

    $imagePath = 'uploads/' . $filename;
}

try {
    $stmt = $pdo->prepare(
        'INSERT INTO menu_items
         (category_id, name, description, price, image_url, is_available)
         VALUES (?, ?, ?, ?, ?, ?)'
    );

    $stmt->execute([
        $categoryId,
        $name,
        $description !== '' ? $description : null,
        $price,
        $imagePath,
        $isAvailable,
    ]);

    $menuItemId = (int) $pdo->lastInsertId();

    // Record the successful menu item creation.
    logAdminActivity(
        $pdo,
        'menu_item_created',
        'menu_item',
        $menuItemId,
        "Added menu item '{$name}' in category #{$categoryId} at KSh {$price}."
    );

    http_response_code(201);

    echo json_encode([
        'success' => true,
        'message' => 'Menu item added successfully.',
        'menu_item' => [
            'id' => $menuItemId,
            'category_id' => $categoryId,
            'name' => $name,
            'description' => $description,
            'price' => $price,
            'image_url' => $imagePath,
            'is_available' => (bool) $isAvailable,
        ],
    ]);

} catch (Throwable $e) {
    if ($savedImage !== null && file_exists($savedImage)) {
        unlink($savedImage);
    }

    error_log($e->getMessage());

    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Unable to add the menu item.',
    ]);
}