<?php

declare(strict_types=1);

/**
 * Record an administrator action.
 *
 * Requires admin-guard.php to have already started
 * and validated the administrator session.
 */
function logAdminActivity(
    PDO $pdo,
    string $action,
    string $entityType,
    ?int $entityId = null,
    string $description = ''
): void {
    try {
        $adminId = isset($_SESSION['user_id'])
            ? (int) $_SESSION['user_id']
            : null;

        $ipAddress = $_SERVER['REMOTE_ADDR'] ?? null;

        $sql = "
            INSERT INTO admin_activity_logs
                (admin_id, action, entity_type, entity_id, description, ip_address)
            VALUES
                (:admin_id, :action, :entity_type, :entity_id, :description, :ip_address)
        ";

        $stmt = $pdo->prepare($sql);

        $stmt->execute([
            ':admin_id' => $adminId,
            ':action' => $action,
            ':entity_type' => $entityType,
            ':entity_id' => $entityId,
            ':description' => $description,
            ':ip_address' => $ipAddress,
        ]);
    } catch (Throwable $e) {
        error_log('Admin activity logging failed: ' . $e->getMessage());
    }
}
