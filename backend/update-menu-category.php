<?php
declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

requireAdmin($pdo);

function updateCategoryRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    updateCategoryRespond(405, [
        'success' => false,
        'message' => 'Only POST requests are allowed.',
    ]);
}

$id = filter_var($_POST['id'] ?? null, FILTER_VALIDATE_INT);
$name = trim($_POST['name'] ?? '');
$description = trim($_POST['description'] ?? '');
$sortOrder = $_POST['sort_order'] ?? null;
$isActive = $_POST['is_active'] ?? null;

if (!$id || $id < 1) {
    updateCategoryRespond(422, [
        'success' => false,
        'message' => 'A valid category ID is required.',
    ]);
}

if ($name === '') {
    updateCategoryRespond(422, [
        'success' => false,
        'message' => 'Category name is required.',
    ]);
}

if (mb_strlen($name) > 100) {
    updateCategoryRespond(422, [
        'success' => false,
        'message' => 'Category name cannot exceed 100 characters.',
    ]);
}

if (
    $sortOrder === null ||
    !ctype_digit((string) $sortOrder)
) {
    updateCategoryRespond(422, [
        'success' => false,
        'message' => 'Sort order must be a non-negative whole number.',
    ]);
}

if (!in_array((string) $isActive, ['0', '1'], true)) {
    updateCategoryRespond(422, [
        'success' => false,
        'message' => 'Invalid category status.',
    ]);
}

try {
    $existing = $pdo->prepare(
        'SELECT id
         FROM menu_categories
         WHERE id = :id
         LIMIT 1'
    );

    $existing->execute(['id' => $id]);

    if (!$existing->fetch()) {
        updateCategoryRespond(404, [
            'success' => false,
            'message' => 'Category not found.',
        ]);
    }

    $duplicate = $pdo->prepare(
        'SELECT id
         FROM menu_categories
         WHERE name = :name
           AND id != :id
         LIMIT 1'
    );

    $duplicate->execute([
        'name' => $name,
        'id' => $id,
    ]);

    if ($duplicate->fetch()) {
        updateCategoryRespond(409, [
            'success' => false,
            'message' => 'Another category already uses this name.',
        ]);
    }

    $stmt = $pdo->prepare(
        'UPDATE menu_categories
         SET
            name = :name,
            description = :description,
            sort_order = :sort_order,
            is_active = :is_active
         WHERE id = :id'
    );

    $stmt->execute([
        'name' => $name,
        'description' => $description !== '' ? $description : null,
        'sort_order' => (int) $sortOrder,
        'is_active' => (int) $isActive,
        'id' => $id,
    ]);

    updateCategoryRespond(200, [
        'success' => true,
        'message' => 'Category updated successfully.',
        'category' => [
            'id' => (int) $id,
            'name' => $name,
            'description' => $description,
            'sort_order' => (int) $sortOrder,
            'is_active' => (bool) $isActive,
        ],
    ]);

} catch (Throwable $e) {
    error_log($e->getMessage());

    updateCategoryRespond(500, [
        'success' => false,
        'message' => 'Could not update category.',
    ]);
}