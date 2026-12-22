<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

requireAdmin($pdo);

function categoryRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    categoryRespond(405, [
        'success' => false,
        'message' => 'Only POST requests are allowed.',
    ]);
}

$name = trim($_POST['name'] ?? '');
$description = trim($_POST['description'] ?? '');
$sortOrder = $_POST['sort_order'] ?? '0';
$isActive = $_POST['is_active'] ?? '1';

if ($name === '') {
    categoryRespond(422, [
        'success' => false,
        'message' => 'Category name is required.',
    ]);
}

if (mb_strlen($name) > 100) {
    categoryRespond(422, [
        'success' => false,
        'message' => 'Category name cannot exceed 100 characters.',
    ]);
}

if (!ctype_digit((string) $sortOrder)) {
    categoryRespond(422, [
        'success' => false,
        'message' => 'Sort order must be a non-negative whole number.',
    ]);
}

if (!in_array((string) $isActive, ['0', '1'], true)) {
    categoryRespond(422, [
        'success' => false,
        'message' => 'Invalid category status.',
    ]);
}

try {
    $check = $pdo->prepare(
        'SELECT id
         FROM menu_categories
         WHERE name = :name
         LIMIT 1'
    );

    $check->execute(['name' => $name]);

    if ($check->fetch()) {
        categoryRespond(409, [
            'success' => false,
            'message' => 'A category with this name already exists.',
        ]);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO menu_categories
            (name, description, sort_order, is_active)
         VALUES
            (:name, :description, :sort_order, :is_active)'
    );

    $stmt->execute([
        'name' => $name,
        'description' => $description !== '' ? $description : null,
        'sort_order' => (int) $sortOrder,
        'is_active' => (int) $isActive,
    ]);

    categoryRespond(201, [
        'success' => true,
        'message' => 'Category created successfully.',
        'category' => [
            'id' => (int) $pdo->lastInsertId(),
            'name' => $name,
            'description' => $description,
            'sort_order' => (int) $sortOrder,
            'is_active' => (bool) $isActive,
        ],
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    categoryRespond(500, [
        'success' => false,
        'message' => 'Could not create category.',
    ]);
}