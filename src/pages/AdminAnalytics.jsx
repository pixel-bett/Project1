import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import {
  AlertTriangle,
  Download,
  Printer,
  RefreshCw,
  UtensilsCrossed,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import "./AdminAnalytics.css";

const ReactApexChart = lazy(() => import("react-apexcharts"));

const API_BASE = "http://localhost/ember-house-api";
const REVENUE_TARGET_KES = 250000;
const TARGET_STORAGE_KEY = "ember-house-revenue-target-kes";

const RANGE_OPTIONS = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "all", label: "All" },
];

const PALETTE = {
  ember: "#d95d24",
  gold: "#e6a832",
  charcoal: "#2b2523",
  darkCohort: "#7d96ad",
  sage: "#3b8a6b",
  slate: "#5b7c99",
  rose: "#c94a4a",
};

const KPI_CONTAINER_VARIANTS = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
    },
  },
};

const KPI_ITEM_VARIANTS = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: "easeOut" },
  },
};

const formatKes = (value) =>
  `KSh ${Number(value || 0).toLocaleString("en-KE", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;

const formatShortDate = (isoDate) => {
  if (!isoDate) return "";
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-KE", {
    month: "short",
    day: "numeric",
  });
};

const formatMonth = (yearMonth) => {
  if (!yearMonth) return "";
  const [year, month] = String(yearMonth).split("-");
  const parsed = new Date(Number(year), Number(month) - 1, 1);
  if (Number.isNaN(parsed.getTime())) return yearMonth;
  return parsed.toLocaleDateString("en-KE", {
    month: "short",
    year: "2-digit",
  });
};

const formatHourSlot = (slot) => {
  const hour = Number(slot);
  if (Number.isNaN(hour)) return slot || "N/A";
  const period = hour >= 12 ? "PM" : "AM";
  const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelveHour}:00 ${period}`;
};

function hasPositiveSeries(data, key = "value") {
  return (
    Array.isArray(data) &&
    data.some((item) => Number(item?.[key] || 0) > 0)
  );
}

function EmptyChartState({ message = "No data for this range." }) {
  return (
    <div className="chart-empty-state" role="status">
      {message}
    </div>
  );
}

function readSavedRevenueTarget() {
  if (typeof window === "undefined") return REVENUE_TARGET_KES;
  try {
    const raw = window.localStorage.getItem(TARGET_STORAGE_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : REVENUE_TARGET_KES;
  } catch {
    return REVENUE_TARGET_KES;
  }
}

function formatCsvHeader(key) {
  return String(key)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function downloadCsv(filename, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return false;

  const keys = Object.keys(rows[0]);
  const headers = keys.map(formatCsvHeader);

  const escapeCell = (value) => {
    let str = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    const escaped = str.replace(/"/g, '""');
    return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
  };

  const lines = [
    "sep=,",
    headers.map(escapeCell).join(","),
    ...rows.map((row) => keys.map((col) => escapeCell(row[col])).join(",")),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

function readThemeTokens(fallbackSurface = "#ffffff") {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { surfaceColor: fallbackSurface, isDark: false };
  }

  const host =
    document.querySelector(".admin-analytics") ||
    document.querySelector(".admin-dashboard") ||
    document.documentElement;

  const dashboardEl = document.querySelector(".admin-dashboard");
  const attrDark =
    document.documentElement.getAttribute("data-theme") === "dark" ||
    document.documentElement.classList.contains("dark") ||
    dashboardEl?.getAttribute("data-theme") === "dark" ||
    dashboardEl?.classList.contains("dark");

  const hasExplicitLight =
    document.documentElement.getAttribute("data-theme") === "light" ||
    dashboardEl?.getAttribute("data-theme") === "light";

  const systemDark =
    window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;

  const isDark = attrDark || (!hasExplicitLight && systemDark);
  const computedSurface = window
    .getComputedStyle(host)
    .getPropertyValue("--eh-surface")
    .trim();

  return {
    surfaceColor: computedSurface || (isDark ? "#1b1716" : fallbackSurface),
    isDark,
  };
}

function useThemeSurface() {
  const [themeTokens, setThemeTokens] = useState(() => readThemeTokens());

  useEffect(() => {
    const sync = () => setThemeTokens(readThemeTokens());
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
    });

    const dashboardEl = document.querySelector(".admin-dashboard");
    if (dashboardEl) {
      observer.observe(dashboardEl, {
        attributes: true,
        attributeFilter: ["data-theme", "class"],
      });
    }

    const mediaQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
    mediaQuery?.addEventListener?.("change", sync);

    return () => {
      observer.disconnect();
      mediaQuery?.removeEventListener?.("change", sync);
    };
  }, []);

  return themeTokens;
}

function DonutCard({ title, data, valueFormatter, strokeColor }) {
  const hasData = hasPositiveSeries(data, "value");

  return (
    <article className="analytics-card">
      <h3>{title}</h3>
      <div className="chart-box">
        {!hasData ? (
          <EmptyChartState message={`No ${title.toLowerCase()} recorded yet.`} />
        ) : (
          <ResponsiveContainer width="100%" height={230}>
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius={52}
                outerRadius={80}
                paddingAngle={3}
                stroke={strokeColor}
                strokeWidth={2}
              >
                {data.map((entry) => (
                  <Cell
                    key={entry.name}
                    fill={entry.color}
                    stroke={strokeColor}
                    strokeWidth={2}
                  />
                ))}
              </Pie>
              <Tooltip formatter={valueFormatter} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        )}
      </div>
    </article>
  );
}

function OrdersRevenueComposedCard({
  data,
  revenueTarget = REVENUE_TARGET_KES,
  onRevenueTargetChange,
}) {
  const [draft, setDraft] = useState(String(revenueTarget));

  useEffect(() => {
    setDraft(String(revenueTarget));
  }, [revenueTarget]);

  const commitTarget = (event) => {
    event?.preventDefault?.();
    const cleaned = Number(String(draft).replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(cleaned) || cleaned <= 0) {
      setDraft(String(revenueTarget));
      return;
    }
    const rounded = Math.round(cleaned);
    setDraft(String(rounded));
    onRevenueTargetChange?.(rounded);
  };

  const latestMonth = data && data.length > 0 ? data[data.length - 1] : null;
  const latestRevenue = Number(latestMonth?.revenue || 0);
  const attainmentPct =
    revenueTarget > 0 ? Math.round((latestRevenue / revenueTarget) * 100) : 0;
  const variance = latestRevenue - revenueTarget;
  const isMet = variance >= 0;

  const hasData =
    Array.isArray(data) &&
    data.some(
      (row) =>
        Number(row?.reservations || 0) > 0 || Number(row?.revenue || 0) > 0,
    );

  return (
    <article className="analytics-card">
      <div className="analytics-card-header-inline">
        <div>
          <h3>Reservations vs. Paid Revenue</h3>
          {latestMonth && (
            <div className="analytics-target-meta">
              <span className={`status-pill ${isMet ? "success" : "warning"}`}>
                {attainmentPct}% of {latestMonth.label} target
              </span>
              <span className="analytics-target-delta">
                {isMet
                  ? `Ahead by ${formatKes(variance)}`
                  : `${formatKes(Math.abs(variance))} to goal`}
              </span>
            </div>
          )}
        </div>

        <form className="analytics-target-form no-print" onSubmit={commitTarget}>
          <label htmlFor="revenue-target-input">Target (KSh)</label>
          <input
            id="revenue-target-input"
            type="number"
            min="1000"
            step="5000"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitTarget}
          />
          <button type="submit" className="ember-button">
            Set
          </button>
          {revenueTarget !== REVENUE_TARGET_KES && (
            <button
              type="button"
              className="ember-button"
              onClick={() => onRevenueTargetChange?.(REVENUE_TARGET_KES)}
              title="Reset to default target"
            >
              Reset
            </button>
          )}
        </form>
      </div>

      <div className="chart-box">
        {!hasData ? (
          <EmptyChartState message="No monthly reservations or revenue for this range." />
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={data}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey="label" />
              <YAxis yAxisId="left" allowDecimals={false} />
              <YAxis
                yAxisId="right"
                orientation="right"
                tickFormatter={(v) => `${Math.round(v / 1000)}k`}
              />
              <Tooltip
                formatter={(value, name) =>
                  name === "Paid Revenue" ? formatKes(value) : value
                }
              />
              <Legend />
              <Bar
                yAxisId="left"
                dataKey="reservations"
                name="Reservations"
                fill={PALETTE.gold}
                radius={[4, 4, 0, 0]}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="revenue"
                name="Paid Revenue"
                stroke={PALETTE.sage}
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
              <ReferenceLine
                yAxisId="right"
                y={revenueTarget}
                stroke={PALETTE.ember}
                strokeDasharray="5 5"
                label={{
                  value: `Target ${Math.round(revenueTarget / 1000)}k`,
                  position: "insideTopRight",
                  fill: PALETTE.ember,
                }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </article>
  );
}

function SeatingHeatmapCard({ slots, isDark }) {
  const { series, options } = useMemo(() => {
    const safeSlots = Array.isArray(slots) ? slots : [];
    if (safeSlots.length === 0) {
      return { series: [], options: {} };
    }

    const seatingAreas = Array.from(
      new Set(safeSlots.map((s) => s.seating || "Main Dining")),
    );

    const hours = Array.from(
      new Set(
        safeSlots
          .map((s) => Number(s.hour_slot))
          .filter((h) => !Number.isNaN(h)),
      ),
    ).sort((a, b) => a - b);

    const slotMap = new Map();
    for (const s of safeSlots) {
      const area = s.seating || "Main Dining";
      const h = Number(s.hour_slot);
      const key = `${area}::${Number.isNaN(h) ? s.hour_slot : h}`;
      slotMap.set(key, (slotMap.get(key) || 0) + Number(s.count || 0));
    }

    const heatmapSeries = seatingAreas.map((area) => ({
      name: area,
      data: hours.map((hour) => ({
        x: formatHourSlot(hour),
        y: slotMap.get(`${area}::${hour}`) || 0,
      })),
    }));

    const chartOptions = {
      chart: {
        type: "heatmap",
        toolbar: { show: false },
        background: "transparent",
        fontFamily: "inherit",
      },
      theme: { mode: isDark ? "dark" : "light" },
      dataLabels: { enabled: true },
      plotOptions: {
        heatmap: {
          shadeIntensity: 0.45,
          radius: 6,
          colorScale: {
            ranges: [
              { from: 0, to: 0, color: isDark ? "#26211f" : "#f3efe9", name: "None" },
              { from: 1, to: 3, color: "#f2c69c", name: "Light" },
              { from: 4, to: 7, color: PALETTE.gold, name: "Steady" },
              { from: 8, to: 9999, color: PALETTE.ember, name: "Peak" },
            ],
          },
        },
      },
      xaxis: { type: "category" },
      tooltip: {
        y: {
          formatter: (val) => `${val} bookings`,
        },
      },
    };

    return { series: heatmapSeries, options: chartOptions };
  }, [slots, isDark]);

  return (
    <article className="analytics-card">
      <h3>Peak Seating &amp; Time Slots Heatmap</h3>
      {series.length === 0 ? (
        <EmptyChartState message="No seating slot data recorded yet." />
      ) : (
        <div className="chart-box">
          <Suspense fallback={<p className="analytics-status">Loading heatmap...</p>}>
            <ReactApexChart
              type="heatmap"
              height={260}
              series={series}
              options={options}
            />
          </Suspense>
        </div>
      )}
    </article>
  );
}

function KpiCard({
  label,
  value,
  subtext,
  accent = false,
  sparklineData = [],
  sparklineColor = PALETTE.ember,
}) {
  const showSparkline =
    Array.isArray(sparklineData) &&
    sparklineData.length >= 2 &&
    sparklineData.some((d) => Number(d?.value || 0) > 0);

  return (
    <motion.article
      className={`analytics-kpi ${accent ? "is-accent" : ""}`}
      variants={KPI_ITEM_VARIANTS}
    >
      <span>{label}</span>
      <strong>{value}</strong>
      {subtext && <small>{subtext}</small>}
      {showSparkline && (
        <div className="kpi-sparkline no-print" aria-hidden="true">
          <ResponsiveContainer width="100%" height={34}>
            <AreaChart data={sparklineData}>
              <Area
                type="monotone"
                dataKey="value"
                stroke={sparklineColor}
                fill={sparklineColor}
                fillOpacity={0.22}
                strokeWidth={1.75}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </motion.article>
  );
}

function AdminAnalytics({
  stats: externalStats,
  analytics: externalAnalytics,
  onNavigate,
}) {
  const { surfaceColor, isDark } = useThemeSurface();
  const [range, setRange] = useState("30d");
  const [hasCustomRange, setHasCustomRange] = useState(false);
  const [revenueTarget, setRevenueTarget] = useState(readSavedRevenueTarget);
  const [stats, setStats] = useState(externalStats || null);
  const [analytics, setAnalytics] = useState(externalAnalytics || null);
  const [loading, setLoading] = useState(!externalStats || !externalAnalytics);
  const [error, setError] = useState("");
  const [exportNotice, setExportNotice] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  const handleRevenueTargetChange = (nextTarget) => {
    setRevenueTarget(nextTarget);
    try {
      window.localStorage.setItem(TARGET_STORAGE_KEY, String(nextTarget));
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  };

  useEffect(() => {
    if (!hasCustomRange && externalStats && externalAnalytics) {
      setStats(externalStats);
      setAnalytics(externalAnalytics);
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadDashboardStats() {
      setLoading(true);
      setError("");

      try {
        const params = new URLSearchParams({ range });
        const response = await fetch(
          `${API_BASE}/dashboard-stats.php?${params.toString()}`,
          {
            method: "GET",
            credentials: "include",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          },
        );

        if (response.status === 401 || response.status === 403) {
          window.location.replace("/Login");
          return;
        }

        const data = await response.json();

        if (!response.ok || data?.success === false) {
          throw new Error(data?.message || "Failed to load dashboard analytics.");
        }

        setStats(data.stats || {});
        setAnalytics(data.analytics || {});
      } catch (err) {
        if (err?.name !== "AbortError") {
          setError(err?.message || "Could not fetch analytics.");
        }
      } finally {
        setLoading(false);
      }
    }

    loadDashboardStats();
    return () => controller.abort();
  }, [externalStats, externalAnalytics, hasCustomRange, range, refreshTick]);

  const monthlyComparison = useMemo(() => {
    const reservations = analytics?.monthlyReservations || [];
    const customers = analytics?.monthlyCustomers || [];
    const revenue = analytics?.monthlyRevenue || [];

    const map = new Map();

    for (const item of reservations) {
      map.set(item.month, {
        month: item.month,
        label: formatMonth(item.month),
        reservations: Number(item.count || 0),
        customers: 0,
        revenue: 0,
      });
    }

    for (const item of customers) {
      const existing = map.get(item.month) || {
        month: item.month,
        label: formatMonth(item.month),
        reservations: 0,
        customers: 0,
        revenue: 0,
      };
      existing.customers = Number(item.count || 0);
      map.set(item.month, existing);
    }

    for (const item of revenue) {
      const existing = map.get(item.month) || {
        month: item.month,
        label: formatMonth(item.month),
        reservations: 0,
        customers: 0,
        revenue: 0,
      };
      existing.revenue = Number(item.revenue || 0);
      map.set(item.month, existing);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.month.localeCompare(b.month),
    );
  }, [analytics]);

  const revenueBreakdownData = useMemo(() => {
    const breakdown = analytics?.revenueBreakdown || {};
    return [
      {
        name: "Paid",
        value: Number(breakdown.paid_revenue || 0),
        color: PALETTE.sage,
      },
      {
        name: "Unpaid",
        value: Number(breakdown.unpaid_revenue || 0),
        color: PALETTE.gold,
      },
      {
        name: "Refunded",
        value: Number(breakdown.refunded_revenue || 0),
        color: PALETTE.rose,
      },
    ];
  }, [analytics]);

  const orderTypesData = useMemo(() => {
    const types = analytics?.orderTypes || [];
    const colors = [PALETTE.ember, PALETTE.gold, PALETTE.slate];
    return types.map((item, idx) => ({
      name: item.type,
      value: Number(item.count || 0),
      color: colors[idx % colors.length],
    }));
  }, [analytics]);

  const guestCohortData = useMemo(() => {
    const cohort = analytics?.guestCohort || {};
    return [
      {
        name: "First-Time Guests",
        value: Number(cohort.first_time || 0),
        color: PALETTE.ember,
      },
      {
        name: "Returning Guests",
        value: Number(cohort.returning_guests || 0),
        color: isDark ? PALETTE.darkCohort : PALETTE.charcoal,
      },
    ];
  }, [analytics, isDark]);

  const dailyReservationsData = useMemo(
    () =>
      (analytics?.dailyReservations || []).map((row) => ({
        ...row,
        label: formatShortDate(row.date),
        count: Number(row.count || 0),
      })),
    [analytics],
  );

  const upcomingReservationsData = useMemo(
    () =>
      (analytics?.upcomingReservations || []).map((row) => ({
        ...row,
        label: formatShortDate(row.date),
        count: Number(row.count || 0),
      })),
    [analytics],
  );

  const favouriteDaysData = useMemo(
    () =>
      (analytics?.favouriteBookingDays || []).map((row) => ({
        day: row.day,
        count: Number(row.count || 0),
      })),
    [analytics],
  );

  const revenueSparkline = useMemo(
    () =>
      monthlyComparison.slice(-6).map((row) => ({
        value: Number(row.revenue || 0),
      })),
    [monthlyComparison],
  );

  const reservationsSparkline = useMemo(
    () =>
      dailyReservationsData.slice(-7).map((row) => ({
        value: Number(row.count || 0),
      })),
    [dailyReservationsData],
  );

  const upcomingSparkline = useMemo(
    () =>
      upcomingReservationsData.slice(-7).map((row) => ({
        value: Number(row.count || 0),
      })),
    [upcomingReservationsData],
  );

  const bestDishes = analytics?.bestDishes || [];
  const monthlyRevenue = analytics?.monthlyRevenue || [];
  const unavailablePopularDishes = analytics?.unavailablePopularDishes || [];
  const seatingHeatmap = analytics?.seatingHeatmap || [];
  const grossRevenue = analytics?.revenueBreakdown?.gross_revenue ?? 0;
  const upcomingTotal =
    analytics?.upcomingTotal ??
    upcomingReservationsData.reduce((sum, item) => sum + item.count, 0);

  const dateStamp = new Date().toISOString().slice(0, 10);

  const handleRangeSelect = (nextRange) => {
    setHasCustomRange(true);
    setRange(nextRange);
  };

  const handlePrintReport = () => {
    window.print();
  };

  const handleExportDishesCsv = () => {
    const rows = bestDishes.map((dish, idx) => ({
      rank: idx + 1,
      dish_name: dish.name ?? "",
      quantity_sold: Number(dish.quantity ?? 0),
      revenue_ksh: Number(dish.sales ?? 0),
    }));

    if (!downloadCsv(`ember-house-best-dishes-${range}-${dateStamp}.csv`, rows)) {
      setExportNotice("No best-selling dish rows to export.");
      return;
    }
    setExportNotice(`Exported ${rows.length} best-selling dishes to CSV.`);
  };

  const handleExportRevenueCsv = () => {
    const rows = monthlyRevenue.map((entry) => ({
      month: entry.month ?? "",
      paid_revenue_ksh: Number(entry.revenue ?? 0),
    }));

    if (!downloadCsv(`ember-house-monthly-revenue-${range}-${dateStamp}.csv`, rows)) {
      setExportNotice("No monthly revenue rows to export.");
      return;
    }
    setExportNotice(`Exported ${rows.length} monthly revenue rows to CSV.`);
  };

  const handleExportCombinedCsv = () => {
    const rows = [
      ...bestDishes.map((dish, idx) => ({
        section: "best_selling_dish",
        rank_or_month: String(idx + 1),
        label: dish.name ?? "",
        quantity_sold: Number(dish.quantity ?? 0),
        revenue_ksh: Number(dish.sales ?? 0),
      })),
      ...monthlyRevenue.map((entry) => ({
        section: "monthly_revenue",
        rank_or_month: entry.month ?? "",
        label: "Paid Revenue",
        quantity_sold: "",
        revenue_ksh: Number(entry.revenue ?? 0),
      })),
    ];

    if (!downloadCsv(`ember-house-analytics-${range}-${dateStamp}.csv`, rows)) {
      setExportNotice("No analytics rows available to export.");
      return;
    }
    setExportNotice(
      `Exported ${bestDishes.length} dishes & ${monthlyRevenue.length} revenue rows to CSV.`,
    );
  };

  if (loading) {
    return (
      <section className="admin-analytics" aria-busy="true">
        <p className="analytics-status">Loading dashboard analytics...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="admin-analytics" role="alert">
        <p className="analytics-error">{error}</p>
        <button
          type="button"
          className="ember-button"
          onClick={() => setRefreshTick((tick) => tick + 1)}
        >
          <RefreshCw size={15} aria-hidden="true" />
          Retry
        </button>
      </section>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <section className="admin-analytics" aria-label="Ember House Analytics">
        <motion.div
          className="analytics-header"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
        >
          <div>
            <h2>Operations &amp; Revenue Analytics</h2>
            <p>
              Live trends across reservations, orders, customers, and menu demand (
              {range.toUpperCase()}).
            </p>
          </div>

          <div className="analytics-actions no-print">
            <div
              className="analytics-range-group"
              role="group"
              aria-label="Analytics date range"
            >
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="ember-button"
                  aria-pressed={range === opt.value}
                  onClick={() => handleRangeSelect(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="ember-button"
              onClick={handleExportDishesCsv}
              disabled={bestDishes.length === 0}
            >
              <Download size={15} aria-hidden="true" />
              Dishes CSV
            </button>
            <button
              type="button"
              className="ember-button"
              onClick={handleExportRevenueCsv}
              disabled={monthlyRevenue.length === 0}
            >
              <Download size={15} aria-hidden="true" />
              Revenue CSV
            </button>
            <button
              type="button"
              className="ember-button"
              onClick={handleExportCombinedCsv}
              disabled={bestDishes.length === 0 && monthlyRevenue.length === 0}
            >
              <Download size={15} aria-hidden="true" />
              Export All CSV
            </button>
            <button
              type="button"
              className="ember-button is-primary"
              onClick={handlePrintReport}
            >
              <Printer size={15} aria-hidden="true" />
              Print Report
            </button>
            <button
              type="button"
              className="ember-button"
              onClick={() => {
                setHasCustomRange(true);
                setRefreshTick((tick) => tick + 1);
              }}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Refresh Data
            </button>
          </div>
        </motion.div>

        {exportNotice && (
          <p className="analytics-status no-print" role="status">
            {exportNotice}
          </p>
        )}

        {/* KPI Summary Strip */}
        <motion.div
          className="analytics-kpis"
          variants={KPI_CONTAINER_VARIANTS}
          initial="hidden"
          animate="visible"
        >
          <KpiCard
            label="Paid Revenue"
            value={formatKes(stats?.paidRevenue)}
            subtext={`Gross: ${formatKes(grossRevenue)}`}
            accent
            sparklineData={revenueSparkline}
            sparklineColor={PALETTE.gold}
          />
          <KpiCard
            label="Total Orders"
            value={Number(stats?.totalOrders || 0)}
            subtext={`${Number(stats?.pendingOrders || 0)} pending · ${Number(
              stats?.completedOrders || 0,
            )} completed`}
          />
          <KpiCard
            label="Total Reservations"
            value={Number(stats?.totalReservations || 0)}
            subtext={`${Number(stats?.confirmedReservations || 0)} confirmed · ${Number(
              stats?.pendingReservations || 0,
            )} pending`}
            sparklineData={reservationsSparkline}
            sparklineColor={PALETTE.ember}
          />
          <KpiCard
            label="Next 7 Days Bookings"
            value={Number(upcomingTotal)}
            subtext={`${Number(stats?.cancelledReservations || 0)} cancelled all-time`}
            sparklineData={upcomingSparkline}
            sparklineColor={PALETTE.sage}
          />
          <KpiCard
            label="Registered Customers"
            value={Number(stats?.registeredCustomers || 0)}
            subtext={`${Number(stats?.completedReservations || 0)} completed visits`}
          />
        </motion.div>

        {/* Menu Alerts */}
        {unavailablePopularDishes.length > 0 && (
          <div
            className="analytics-alert-card"
            role="region"
            aria-label="Menu Alerts"
          >
            <div className="analytics-alert-header">
              <h3 className="analytics-alert-title">
                <AlertTriangle size={16} aria-hidden="true" />
                Unavailable Popular Dishes
              </h3>
              {typeof onNavigate === "function" && (
                <button
                  type="button"
                  className="ember-button no-print"
                  onClick={() => onNavigate("Menu Management")}
                >
                  <UtensilsCrossed size={15} aria-hidden="true" />
                  Restock / Edit Menu
                </button>
              )}
            </div>
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th>Dish</th>
                    <th>Historical Orders</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {unavailablePopularDishes.map((dish) => (
                    <tr key={dish.id}>
                      <td>{dish.name}</td>
                      <td>{dish.orders_count}</td>
                      <td>
                        <span className="status-pill danger">Unavailable</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Primary Trend Charts */}
        <div className="analytics-grid two-col">
          <article className="analytics-card">
            <h3>
              Daily Reservations ({range === "all" ? "All Time" : range.toUpperCase()})
            </h3>
            <div className="chart-box">
              {!hasPositiveSeries(dailyReservationsData, "count") ? (
                <EmptyChartState message="No daily reservations for this range." />
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={dailyReservationsData}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                    <XAxis dataKey="label" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="count"
                      name="Reservations"
                      stroke={PALETTE.ember}
                      fill={PALETTE.ember}
                      fillOpacity={0.22}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </article>

          <article className="analytics-card">
            <h3>Upcoming Reservations (Next 7 Days)</h3>
            <div className="chart-box">
              {!hasPositiveSeries(upcomingReservationsData, "count") ? (
                <EmptyChartState message="No upcoming reservations in the next 7 days." />
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={upcomingReservationsData}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                    <XAxis dataKey="label" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar
                      dataKey="count"
                      name="Upcoming Bookings"
                      fill={PALETTE.gold}
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </article>
        </div>

        {/* Multi-Metric Charts */}
        <div className="analytics-grid two-col">
          <article className="analytics-card">
            <h3>Monthly Reservations &amp; Customers</h3>
            <div className="chart-box">
              {!monthlyComparison.some(
                (row) =>
                  Number(row?.reservations || 0) > 0 ||
                  Number(row?.customers || 0) > 0,
              ) ? (
                <EmptyChartState message="No monthly reservation or customer data yet." />
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={monthlyComparison}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                    <XAxis dataKey="label" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="reservations"
                      name="Reservations"
                      fill={PALETTE.ember}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="customers"
                      name="New Customers"
                      fill={PALETTE.slate}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </article>

          <OrdersRevenueComposedCard
            data={monthlyComparison}
            revenueTarget={revenueTarget}
            onRevenueTargetChange={handleRevenueTargetChange}
          />
        </div>

        {/* Breakdown Donuts */}
        <div className="analytics-grid three-col">
          <DonutCard
            title="Revenue Breakdown"
            data={revenueBreakdownData}
            valueFormatter={(value) => formatKes(value)}
            strokeColor={surfaceColor}
          />

          <DonutCard
            title="Order Channels"
            data={orderTypesData}
            strokeColor={surfaceColor}
          />

          <DonutCard
            title="Guest Cohort"
            data={guestCohortData}
            strokeColor={surfaceColor}
          />
        </div>

        {/* Favourite Booking Days + Tables */}
        <div className="analytics-grid two-col">
          <article className="analytics-card">
            <h3>Favourite Booking Days</h3>
            <div className="chart-box">
              {!hasPositiveSeries(favouriteDaysData, "count") ? (
                <EmptyChartState message="No booking day distribution for this range." />
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart
                    data={favouriteDaysData}
                    layout="vertical"
                    margin={{ left: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                    <XAxis type="number" allowDecimals={false} />
                    <YAxis type="category" dataKey="day" width={88} />
                    <Tooltip />
                    <Bar
                      dataKey="count"
                      name="Bookings"
                      fill={PALETTE.ember}
                      radius={[0, 6, 6, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </article>

          <article className="analytics-card">
            <h3>Best-Selling Dishes</h3>
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th>Dish</th>
                    <th>Qty Sold</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {bestDishes.length === 0 ? (
                    <tr>
                      <td colSpan={3}>No completed dish sales yet.</td>
                    </tr>
                  ) : (
                    bestDishes.map((dish) => (
                      <tr key={dish.name}>
                        <td>{dish.name}</td>
                        <td>{dish.quantity}</td>
                        <td>{formatKes(dish.sales)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </div>

        {/* Peak Seating & Time Slots Heatmap + Table */}
        <div className="analytics-grid two-col">
          <SeatingHeatmapCard slots={seatingHeatmap} isDark={isDark} />

          <article className="analytics-card">
            <h3>Peak Seating &amp; Time Slots</h3>
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th>Seating Area</th>
                    <th>Time Slot</th>
                    <th>Bookings</th>
                  </tr>
                </thead>
                <tbody>
                  {seatingHeatmap.length === 0 ? (
                    <tr>
                      <td colSpan={3}>No seating slot data recorded yet.</td>
                    </tr>
                  ) : (
                    seatingHeatmap.map((slot, index) => (
                      <tr key={`${slot.seating}-${slot.hour_slot}-${index}`}>
                        <td>{slot.seating}</td>
                        <td>{formatHourSlot(slot.hour_slot)}</td>
                        <td>{slot.count}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </section>
    </MotionConfig>
  );
}

export default AdminAnalytics;