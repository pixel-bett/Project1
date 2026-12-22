<?php

declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

date_default_timezone_set('Africa/Nairobi');

function activityLogsRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    activityLogsRespond(405, [
        'success' => false,
        'message' => 'Use GET to fetch activity logs.',
    ]);
}

requireAdmin($pdo);

$entityType = isset($_GET['entity_type']) ? trim((string) $_GET['entity_type']) : 'all';
$allowedEntities = ['all', 'reservation', 'order', 'customer', 'menu'];

if (!in_array($entityType, $allowedEntities, true)) {
    $entityType = 'all';
}

$limit = filter_var(
    $_GET['limit'] ?? 100,
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 1, 'max_range' => 250]]
);
$limit = $limit ?: 100;

try {
    $sql = 'SELECT
                l.id,
                l.admin_id,
                COALESCE(u.name, \'Administrator\') AS admin_name,
                COALESCE(u.email, \'\') AS admin_email,
                l.action,
                l.entity_type,
                l.entity_id,
                l.description,
                l.ip_address,
                l.created_at
            FROM admin_activity_logs l
            LEFT JOIN users u ON u.id = l.admin_id';

    $params = [];

    if ($entityType !== 'all') {
        $sql .= ' WHERE l.entity_type = ?';
        $params[] = $entityType;
    }

    $sql .= ' ORDER BY l.created_at DESC, l.id DESC LIMIT ?';

    $stmt = $pdo->prepare($sql);
    $paramIndex = 1;
    foreach ($params as $param) {
        $stmt->bindValue($paramIndex++, $param, PDO::PARAM_STR);
    }
    $stmt->bindValue($paramIndex, $limit, PDO::PARAM_INT);
    $stmt->execute();
    $logs = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $formattedLogs = array_map(static function (array $row): array {
        return [
            'id' => (int) $row['id'],
            'admin_id' => $row['admin_id'] !== null ? (int) $row['admin_id'] : null,
            'admin_name' => (string) ($row['admin_name'] ?? 'Administrator'),
            'admin_email' => (string) ($row['admin_email'] ?? ''),
            'action' => (string) ($row['action'] ?? ''),
            'entity_type' => (string) ($row['entity_type'] ?? ''),
            'entity_id' => $row['entity_id'] !== null ? (int) $row['entity_id'] : null,
            'description' => (string) ($row['description'] ?? ''),
            'ip_address' => (string) ($row['ip_address'] ?? ''),
            'created_at' => (string) ($row['created_at'] ?? ''),
        ];
    }, $logs);

    activityLogsRespond(200, [
        'success' => true,
        'logs' => $formattedLogs,
    ]);
} catch (Throwable $e) {
    error_log('Activity logs fetch failed: ' . $e->getMessage());
    activityLogsRespond(500, [
        'success' => false,
        'message' => 'Could not load activity logs.',
    ]);
}
