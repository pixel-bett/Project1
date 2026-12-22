<?php

declare(strict_types=1);

require_once __DIR__ . '/admin-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

date_default_timezone_set('Africa/Nairobi');

function dashboardRespond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    dashboardRespond(405, [
        'success' => false,
        'message' => 'Use GET to retrieve dashboard statistics.',
    ]);
}

requireAdmin($pdo);

$range = strtolower(trim((string) ($_GET['range'] ?? '30d')));
$allowedRanges = ['7d', '30d', '90d', 'all'];
if (!in_array($range, $allowedRanges, true)) {
    $range = '30d';
}

try {
    // Consolidated reservation statistics.
    $resStats = $pdo->query(
        "SELECT
            COUNT(*) AS total_reservations,
            COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_reservations,
            COALESCE(SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_reservations,
            COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_reservations,
            COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_reservations
         FROM reservations"
    )->fetch(PDO::FETCH_ASSOC) ?: [];

    $totalReservations = (int) ($resStats['total_reservations'] ?? 0);
    $pendingReservations = (int) ($resStats['pending_reservations'] ?? 0);
    $confirmedReservations = (int) ($resStats['confirmed_reservations'] ?? 0);
    $cancelledReservations = (int) ($resStats['cancelled_reservations'] ?? 0);
    $completedReservations = (int) ($resStats['completed_reservations'] ?? 0);

    // Count registered customers only.
    $registeredCustomers = (int) $pdo
        ->query("SELECT COUNT(*) FROM users WHERE role = 'customer'")
        ->fetchColumn();

    // Consolidated order statistics and revenue breakdown.
    $orderStats = $pdo->query(
        "SELECT
            COUNT(*) AS total_orders,
            COALESCE(SUM(CASE WHEN order_status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_orders,
            COALESCE(SUM(CASE WHEN order_status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_orders,
            COALESCE(SUM(CASE WHEN order_status <> 'cancelled' THEN total_amount ELSE 0 END), 0) AS gross_revenue,
            COALESCE(SUM(CASE WHEN payment_status = 'paid' AND order_status <> 'cancelled' THEN total_amount ELSE 0 END), 0) AS paid_revenue,
            COALESCE(SUM(CASE WHEN payment_status = 'unpaid' AND order_status <> 'cancelled' THEN total_amount ELSE 0 END), 0) AS unpaid_revenue,
            COALESCE(SUM(CASE WHEN payment_status = 'refunded' THEN total_amount ELSE 0 END), 0) AS refunded_revenue
         FROM orders"
    )->fetch(PDO::FETCH_ASSOC) ?: [];

    $totalOrders = (int) ($orderStats['total_orders'] ?? 0);
    $pendingOrders = (int) ($orderStats['pending_orders'] ?? 0);
    $completedOrders = (int) ($orderStats['completed_orders'] ?? 0);
    $paidRevenue = (float) ($orderStats['paid_revenue'] ?? 0);

    $revenueBreakdown = [
        'gross_revenue' => (float) ($orderStats['gross_revenue'] ?? 0),
        'paid_revenue' => $paidRevenue,
        'unpaid_revenue' => (float) ($orderStats['unpaid_revenue'] ?? 0),
        'refunded_revenue' => (float) ($orderStats['refunded_revenue'] ?? 0),
    ];

    // --------------------------------------------------
    // UNAVAILABLE POPULAR DISHES (MENU ALERTS)
    // --------------------------------------------------

    $unavailablePopularDishes = [];

    try {
        $unavailableStmt = $pdo->query(
            "SELECT
                m.id,
                m.name,
                COALESCE(SUM(CASE WHEN o.order_status <> 'cancelled' THEN oi.quantity ELSE 0 END), 0) AS orders_count
             FROM menu_items m
             LEFT JOIN order_items oi ON oi.menu_item_id = m.id
             LEFT JOIN orders o ON o.id = oi.order_id
             WHERE m.is_available = 0
             GROUP BY m.id, m.name
             HAVING orders_count > 0
             ORDER BY orders_count DESC, m.name ASC
             LIMIT 5"
        );

        foreach ($unavailableStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $unavailablePopularDishes[] = [
                'id' => (int) $row['id'],
                'name' => (string) $row['name'],
                'orders_count' => (int) $row['orders_count'],
            ];
        }
    } catch (Throwable) {
        $unavailablePopularDishes = [];
    }

    // --------------------------------------------------
    // PEAK SEATING & TIME SLOT HEATMAP
    // --------------------------------------------------

    $seatingHeatmap = [];

    try {
        $seatingStmt = $pdo->query(
            "SELECT
                COALESCE(NULLIF(TRIM(seating), ''), 'Unspecified') AS seating,
                SUBSTRING(reservation_time, 1, 2) AS hour_slot,
                COUNT(*) AS total
             FROM reservations
             WHERE status <> 'cancelled'
               AND reservation_time IS NOT NULL
               AND reservation_time <> ''
             GROUP BY seating, hour_slot
             ORDER BY total DESC, seating ASC
             LIMIT 8"
        );

        foreach ($seatingStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $seatingHeatmap[] = [
                'seating' => (string) $row['seating'],
                'hour_slot' => (string) $row['hour_slot'],
                'count' => (int) $row['total'],
            ];
        }
    } catch (Throwable) {
        $seatingHeatmap = [];
    }

    // --------------------------------------------------
    // GUEST COHORT (FIRST-TIME VS RETURNING)
    // --------------------------------------------------

    $guestCohortRow = $pdo->query(
        "SELECT
            COALESCE(SUM(CASE WHEN booking_count = 1 THEN 1 ELSE 0 END), 0) AS first_time,
            COALESCE(SUM(CASE WHEN booking_count > 1 THEN 1 ELSE 0 END), 0) AS returning_guests
         FROM (
            SELECT LOWER(TRIM(email)) AS guest_key, COUNT(*) AS booking_count
            FROM reservations
            WHERE email IS NOT NULL AND TRIM(email) <> ''
            GROUP BY LOWER(TRIM(email))
         ) AS guest_bookings"
    )->fetch(PDO::FETCH_ASSOC) ?: [];

    $guestCohort = [
        'first_time' => (int) ($guestCohortRow['first_time'] ?? 0),
        'returning_guests' => (int) ($guestCohortRow['returning_guests'] ?? 0),
    ];

    // Date boundaries based on selected range.
    $today = new DateTimeImmutable('today');
    $tomorrowAfterSevenDays = $today->modify('+7 days');

    $dailyDays = match ($range) {
        '7d' => 7,
        '30d' => 30,
        '90d' => 90,
        'all' => 90,
    };
    $dailyStart = $today->modify('-' . ($dailyDays - 1) . ' days');

    $monthSpan = match ($range) {
        '7d' => 3,
        '30d' => 6,
        '90d' => 6,
        'all' => 12,
    };
    $currentMonth = $today->modify('first day of this month');
    $monthStart = $currentMonth->modify('-' . ($monthSpan - 1) . ' months');
    $nextMonth = $currentMonth->modify('+1 month');

    // --------------------------------------------------
    // DAILY RESERVATION TREND
    // --------------------------------------------------

    if ($range === 'all') {
        $dailyStmt = $pdo->query(
            'SELECT reservation_date, COUNT(*) AS total
             FROM reservations
             GROUP BY reservation_date
             ORDER BY reservation_date ASC'
        );
        $dailyReservations = [];
        foreach ($dailyStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $dailyReservations[] = [
                'date' => (string) $row['reservation_date'],
                'count' => (int) $row['total'],
            ];
        }
    } else {
        $dailyStmt = $pdo->prepare(
            'SELECT reservation_date, COUNT(*) AS total
             FROM reservations
             WHERE reservation_date >= ?
               AND reservation_date <= ?
             GROUP BY reservation_date
             ORDER BY reservation_date ASC'
        );
        $dailyStmt->execute([
            $dailyStart->format('Y-m-d'),
            $today->format('Y-m-d'),
        ]);

        $dailyLookup = [];
        foreach ($dailyStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $dailyLookup[$row['reservation_date']] = (int) $row['total'];
        }

        $dailyReservations = [];
        for ($i = 0; $i < $dailyDays; $i++) {
            $dateKey = $dailyStart->modify("+{$i} days")->format('Y-m-d');
            $dailyReservations[] = [
                'date' => $dateKey,
                'count' => $dailyLookup[$dateKey] ?? 0,
            ];
        }
    }

    // --------------------------------------------------
    // MONTHLY RESERVATION TREND
    // --------------------------------------------------

    if ($range === 'all') {
        $monthlyReservationStmt = $pdo->query(
            "SELECT DATE_FORMAT(reservation_date, '%Y-%m') AS month,
                    COUNT(*) AS total
             FROM reservations
             GROUP BY DATE_FORMAT(reservation_date, '%Y-%m')
             ORDER BY month ASC"
        );
        $monthlyReservations = [];
        foreach ($monthlyReservationStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $monthlyReservations[] = [
                'month' => (string) $row['month'],
                'count' => (int) $row['total'],
            ];
        }
    } else {
        $monthlyReservationStmt = $pdo->prepare(
            "SELECT DATE_FORMAT(reservation_date, '%Y-%m') AS month,
                    COUNT(*) AS total
             FROM reservations
             WHERE reservation_date >= ?
               AND reservation_date < ?
             GROUP BY DATE_FORMAT(reservation_date, '%Y-%m')
             ORDER BY month ASC"
        );
        $monthlyReservationStmt->execute([
            $monthStart->format('Y-m-d'),
            $nextMonth->format('Y-m-d'),
        ]);

        $monthlyReservationLookup = [];
        foreach ($monthlyReservationStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $monthlyReservationLookup[$row['month']] = (int) $row['total'];
        }

        $monthlyReservations = [];
        for ($i = 0; $i < $monthSpan; $i++) {
            $monthKey = $monthStart->modify("+{$i} months")->format('Y-m');
            $monthlyReservations[] = [
                'month' => $monthKey,
                'count' => $monthlyReservationLookup[$monthKey] ?? 0,
            ];
        }
    }

    // --------------------------------------------------
    // MONTHLY CUSTOMER REGISTRATIONS
    // --------------------------------------------------

    if ($range === 'all') {
        $monthlyCustomerStmt = $pdo->query(
            "SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
                    COUNT(*) AS total
             FROM users
             WHERE role = 'customer'
             GROUP BY DATE_FORMAT(created_at, '%Y-%m')
             ORDER BY month ASC"
        );
        $monthlyCustomers = [];
        foreach ($monthlyCustomerStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $monthlyCustomers[] = [
                'month' => (string) $row['month'],
                'count' => (int) $row['total'],
            ];
        }
    } else {
        $monthlyCustomerStmt = $pdo->prepare(
            "SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
                    COUNT(*) AS total
             FROM users
             WHERE role = 'customer'
               AND created_at >= ?
               AND created_at < ?
             GROUP BY DATE_FORMAT(created_at, '%Y-%m')
             ORDER BY month ASC"
        );
        $monthlyCustomerStmt->execute([
            $monthStart->format('Y-m-d H:i:s'),
            $nextMonth->format('Y-m-d H:i:s'),
        ]);

        $monthlyCustomerLookup = [];
        foreach ($monthlyCustomerStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $monthlyCustomerLookup[$row['month']] = (int) $row['total'];
        }

        $monthlyCustomers = [];
        for ($i = 0; $i < $monthSpan; $i++) {
            $monthKey = $monthStart->modify("+{$i} months")->format('Y-m');
            $monthlyCustomers[] = [
                'month' => $monthKey,
                'count' => $monthlyCustomerLookup[$monthKey] ?? 0,
            ];
        }
    }

    // --------------------------------------------------
    // UPCOMING RESERVATIONS: TODAY THROUGH NEXT SIX DAYS
    // --------------------------------------------------

    $upcomingStmt = $pdo->prepare(
        "SELECT reservation_date, COUNT(*) AS total
         FROM reservations
         WHERE reservation_date >= ?
           AND reservation_date < ?
           AND status <> 'cancelled'
         GROUP BY reservation_date
         ORDER BY reservation_date ASC"
    );
    $upcomingStmt->execute([
        $today->format('Y-m-d'),
        $tomorrowAfterSevenDays->format('Y-m-d'),
    ]);

    $upcomingLookup = [];
    foreach ($upcomingStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $upcomingLookup[$row['reservation_date']] = (int) $row['total'];
    }

    $upcomingReservations = [];
    for ($i = 0; $i < 7; $i++) {
        $dateKey = $today->modify("+{$i} days")->format('Y-m-d');
        $upcomingReservations[] = [
            'date' => $dateKey,
            'count' => $upcomingLookup[$dateKey] ?? 0,
        ];
    }

    $upcomingTotal = array_sum(
        array_column($upcomingReservations, 'count')
    );

    // --------------------------------------------------
    // FAVOURITE BOOKING DAYS
    // --------------------------------------------------

    $bookingDaysStmt = $pdo->query(
        "SELECT DAYOFWEEK(reservation_date) AS day_number,
                COUNT(*) AS total
         FROM reservations
         WHERE status <> 'cancelled'
         GROUP BY DAYOFWEEK(reservation_date)"
    );

    $bookingDaysLookup = [];
    foreach ($bookingDaysStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $bookingDaysLookup[(int) $row['day_number']] = (int) $row['total'];
    }

    $bookingDayNames = [
        2 => 'Monday',
        3 => 'Tuesday',
        4 => 'Wednesday',
        5 => 'Thursday',
        6 => 'Friday',
        7 => 'Saturday',
        1 => 'Sunday',
    ];

    $favouriteBookingDays = [];
    foreach ($bookingDayNames as $dayNumber => $dayName) {
        $favouriteBookingDays[] = [
            'day' => $dayName,
            'count' => $bookingDaysLookup[$dayNumber] ?? 0,
        ];
    }

    // --------------------------------------------------
    // BEST-SELLING DISHES
    // --------------------------------------------------

    $bestDishesStmt = $pdo->query(
        "SELECT
            oi.item_name AS dish_name,
            SUM(oi.quantity) AS total_quantity,
            SUM(oi.subtotal) AS total_sales
         FROM order_items oi
         INNER JOIN orders o ON o.id = oi.order_id
         WHERE o.order_status <> 'cancelled'
         GROUP BY oi.item_name
         ORDER BY total_quantity DESC, total_sales DESC
         LIMIT 5"
    );

    $bestDishes = [];
    foreach ($bestDishesStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $bestDishes[] = [
            'name' => $row['dish_name'],
            'quantity' => (int) $row['total_quantity'],
            'sales' => (float) $row['total_sales'],
        ];
    }

    // --------------------------------------------------
    // ORDER TYPE BREAKDOWN
    // --------------------------------------------------

    $orderTypesStmt = $pdo->query(
        "SELECT order_type, COUNT(*) AS total
         FROM orders
         WHERE order_status <> 'cancelled'
         GROUP BY order_type"
    );

    $orderTypesLookup = [];
    foreach ($orderTypesStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $orderTypesLookup[$row['order_type']] = (int) $row['total'];
    }

    $orderTypes = [
        ['type' => 'Dine-in', 'count' => $orderTypesLookup['dine_in'] ?? 0],
        ['type' => 'Takeaway', 'count' => $orderTypesLookup['takeaway'] ?? 0],
        ['type' => 'Delivery', 'count' => $orderTypesLookup['delivery'] ?? 0],
    ];

    // --------------------------------------------------
    // MONTHLY PAID REVENUE
    // --------------------------------------------------

    if ($range === 'all') {
        $monthlyRevenueStmt = $pdo->query(
            "SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
                    COALESCE(SUM(total_amount), 0) AS revenue
             FROM orders
             WHERE payment_status = 'paid'
               AND order_status <> 'cancelled'
             GROUP BY DATE_FORMAT(created_at, '%Y-%m')
             ORDER BY month ASC"
        );
        $monthlyRevenue = [];
        foreach ($monthlyRevenueStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $monthlyRevenue[] = [
                'month' => (string) $row['month'],
                'revenue' => (float) $row['revenue'],
            ];
        }
    } else {
        $monthlyRevenueStmt = $pdo->prepare(
            "SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
                    COALESCE(SUM(total_amount), 0) AS revenue
             FROM orders
             WHERE payment_status = 'paid'
               AND order_status <> 'cancelled'
               AND created_at >= ?
               AND created_at < ?
             GROUP BY DATE_FORMAT(created_at, '%Y-%m')
             ORDER BY month ASC"
        );
        $monthlyRevenueStmt->execute([
            $monthStart->format('Y-m-d H:i:s'),
            $nextMonth->format('Y-m-d H:i:s'),
        ]);

        $monthlyRevenueLookup = [];
        foreach ($monthlyRevenueStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $monthlyRevenueLookup[$row['month']] = (float) $row['revenue'];
        }

        $monthlyRevenue = [];
        for ($i = 0; $i < $monthSpan; $i++) {
            $monthKey = $monthStart->modify("+{$i} months")->format('Y-m');
            $monthlyRevenue[] = [
                'month' => $monthKey,
                'revenue' => $monthlyRevenueLookup[$monthKey] ?? 0,
            ];
        }
    }

    // --------------------------------------------------
    // RETURN ALL DASHBOARD STATISTICS
    // --------------------------------------------------

    dashboardRespond(200, [
        'success' => true,
        'range' => $range,
        'stats' => [
            'totalReservations' => $totalReservations,
            'pendingReservations' => $pendingReservations,
            'confirmedReservations' => $confirmedReservations,
            'cancelledReservations' => $cancelledReservations,
            'completedReservations' => $completedReservations,
            'registeredCustomers' => $registeredCustomers,
            'totalOrders' => $totalOrders,
            'pendingOrders' => $pendingOrders,
            'completedOrders' => $completedOrders,
            'paidRevenue' => $paidRevenue,
        ],
        'analytics' => [
            'dailyReservations' => $dailyReservations,
            'monthlyReservations' => $monthlyReservations,
            'monthlyCustomers' => $monthlyCustomers,
            'upcomingReservations' => $upcomingReservations,
            'upcomingTotal' => $upcomingTotal,
            'favouriteBookingDays' => $favouriteBookingDays,
            'bestDishes' => $bestDishes,
            'orderTypes' => $orderTypes,
            'monthlyRevenue' => $monthlyRevenue,
            'revenueBreakdown' => $revenueBreakdown,
            'unavailablePopularDishes' => $unavailablePopularDishes,
            'seatingHeatmap' => $seatingHeatmap,
            'guestCohort' => $guestCohort,
        ],
    ]);
} catch (Throwable $e) {
    error_log($e->getMessage());

    dashboardRespond(500, [
        'success' => false,
        'message' => 'Could not load dashboard statistics.',
    ]);
}
