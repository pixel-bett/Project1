import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useTheme,
  ThemeToggle,
  AccentPicker,
  CommandPalette,
  useCommandK,
  ToastProvider,
  useToast,
  CountUp,
  BusyHours,
  Skeleton,
} from "./DashboardExtras";
import "./AdminAnalytics.css";
import "./AdminDashboard.css";

const AdminAnalytics = lazy(() => import("./AdminAnalytics"));
const MenuManagement = lazy(() => import("./MenuManagement"));
const OrderManagement = lazy(() => import("./OrderManagement"));

const API = "http://localhost/ember-house-api";
const AUTO_REFRESH_MS = 30_000;
const PAGE_SIZE = 10;

function formatCsvHeader(key) {
  return String(key)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function downloadCsv(filename, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return;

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
}

function formatReservationDate(date) {
  if (!date) return "—";
  const parsedDate = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) return date;

  return parsedDate.toLocaleDateString("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatCreatedAt(date) {
  if (!date) return "—";
  const parsedDate = new Date(String(date).replace(" ", "T"));
  if (Number.isNaN(parsedDate.getTime())) return date;

  return parsedDate.toLocaleString("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatStatus(status) {
  if (!status) return "Unknown";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function getActivityBadgeClass(entry) {
  const action = String(entry?.action || "").toLowerCase();
  const entity = String(entry?.entity_type || "").toLowerCase();

  if (
    action.includes("deactivate") ||
    action.includes("cancel") ||
    action.includes("delete") ||
    action.includes("refund")
  ) {
    return "status-cancelled";
  }
  if (entity === "order") return "status-pending";
  if (entity === "customer") return "status-completed";
  return "status-confirmed";
}

function formatAnalyticsDate(date) {
  if (!date) return "—";
  const parsedDate = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) return date;

  return parsedDate.toLocaleDateString("en-KE", {
    day: "numeric",
    month: "short",
  });
}

function formatAnalyticsMonth(month) {
  if (!month) return "—";
  const parsedDate = new Date(`${month}-01T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) return month;

  return parsedDate.toLocaleDateString("en-KE", {
    month: "short",
    year: "2-digit",
  });
}

function formatCurrency(value) {
  return `KSh ${Number(value || 0).toLocaleString("en-KE", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatPercent(numerator, denominator) {
  const num = Number(numerator) || 0;
  const den = Number(denominator) || 0;
  if (den <= 0) return "0%";
  return `${((num / den) * 100).toFixed(1)}%`;
}

function TablePagination({
  page,
  totalItems,
  pageSize,
  onPageChange,
  idPrefix = "admin-table",
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const [draft, setDraft] = useState(String(page));
  const inputId = `${idPrefix}-jump-page`;

  useEffect(() => {
    setDraft(String(page));
  }, [page]);

  if (totalItems <= pageSize) return null;

  function commitJump(event) {
    event.preventDefault();
    const parsed = Number.parseInt(draft, 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(page));
      return;
    }
    const clamped = Math.min(totalPages, Math.max(1, parsed));
    setDraft(String(clamped));
    onPageChange(clamped);
  }

  return (
    <div className="admin-pagination" role="navigation" aria-label="Pagination">
      <button
        type="button"
        className="admin-secondary-button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </button>

      <form className="admin-jump-form" onSubmit={commitJump}>
        <label htmlFor={inputId}>Page</label>
        <input
          id={inputId}
          type="number"
          min={1}
          max={totalPages}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitJump}
        />
        <span>of {totalPages}</span>
      </form>

      <button
        type="button"
        className="admin-secondary-button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </button>
    </div>
  );
}

function AnalyticsChart({
  title,
  description,
  items,
  labelKey,
  formatLabel,
  valueKey = "count",
  formatValue,
  emptyMessage = "No data available for this period yet.",
}) {
  const safeItems = Array.isArray(items) ? items : [];

  const maximum = Math.max(
    1,
    ...safeItems.map((item) => Number(item[valueKey]) || 0),
  );

  const hasData = safeItems.some((item) => (Number(item[valueKey]) || 0) > 0);

  return (
    <article className="admin-analytics-card">
      <div className="admin-analytics-card-heading">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>

      {!hasData ? (
        <p className="admin-analytics-empty">{emptyMessage}</p>
      ) : (
        <div className="admin-analytics-chart">
          {safeItems.map((item, index) => {
            const value = Number(item[valueKey]) || 0;
            const width = (value / maximum) * 100;

            return (
              <div
                className="admin-analytics-row"
                key={`${item[labelKey]}-${index}`}
              >
                <span className="admin-analytics-label">
                  {formatLabel ? formatLabel(item[labelKey]) : item[labelKey]}
                </span>

                <div
                  className="admin-analytics-bar-track"
                  role="progressbar"
                  aria-valuenow={value}
                  aria-valuemin={0}
                  aria-valuemax={maximum}
                  aria-label={`${item[labelKey]}: ${value}`}
                >
                  <div
                    className="admin-analytics-bar-fill"
                    style={{ width: `${width}%` }}
                  />
                </div>

                <strong className="admin-analytics-count">
                  {formatValue ? formatValue(value) : value}
                </strong>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

function AnalyticsPieChart({
  title,
  description,
  items,
  labelKey,
  emptyMessage = "No order data available yet.",
}) {
  const safeItems = Array.isArray(items) ? items : [];

  const total = safeItems.reduce(
    (sum, item) => sum + (Number(item.count) || 0),
    0,
  );

  const chartColors = [
    "#f45d22",
    "#111315",
    "#657b65",
    "#e2a15c",
    "#8b8174",
    "#d5b98c",
    "#6c5143",
  ];

  const segments = safeItems.reduce((acc, item, index) => {
    const value = Number(item.count) || 0;
    const angle = total > 0 ? (value / total) * 360 : 0;
    const start = acc.length > 0 ? acc[acc.length - 1].end : 0;
    const end = start + angle;

    acc.push({
      label: item[labelKey],
      value,
      color: chartColors[index % chartColors.length],
      start,
      end,
      percentage: total > 0 ? (value / total) * 100 : 0,
    });

    return acc;
  }, []);

  const gradient =
    total > 0
      ? `conic-gradient(${segments
          .map(
            (segment) =>
              `${segment.color} ${segment.start}deg ${segment.end}deg`,
          )
          .join(", ")})`
      : "#e8e9ec";

  return (
    <article className="admin-analytics-card">
      <div className="admin-analytics-card-heading">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>

      {total === 0 ? (
        <p className="admin-analytics-empty">{emptyMessage}</p>
      ) : (
        <div className="admin-pie-layout">
          <div
            className="admin-pie-chart"
            style={{ background: gradient }}
            role="img"
            aria-label={`${title}. Total: ${total}`}
          >
            <div className="admin-pie-hole">
              <strong>{total}</strong>
              <span>Total</span>
            </div>
          </div>

          <div className="admin-pie-legend">
            {segments.map((segment) => (
              <div className="admin-pie-legend-item" key={segment.label}>
                <span
                  className="admin-pie-legend-dot"
                  style={{ backgroundColor: segment.color }}
                />

                <span className="admin-pie-legend-name">{segment.label}</span>

                <strong>
                  {segment.value} ({segment.percentage.toFixed(1)}%)
                </strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

function RevenueSplitCard({ breakdown, fallbackPaidRevenue }) {
  const paid = Number(breakdown?.paid_revenue ?? fallbackPaidRevenue ?? 0);
  const unpaid = Number(breakdown?.unpaid_revenue ?? 0);
  const refunded = Number(breakdown?.refunded_revenue ?? 0);
  const total = Math.max(1, paid + unpaid + refunded);

  return (
    <article className="admin-analytics-card">
      <div className="admin-analytics-card-heading">
        <h3>Revenue vs. Unpaid & Refunds</h3>
        <p>Cash collected compared with open bills and refunds.</p>
      </div>

      <div className="admin-split-bar" aria-hidden="true">
        <div
          className="admin-split-seg-paid"
          style={{ width: `${(paid / total) * 100}%` }}
        />
        <div
          className="admin-split-seg-unpaid"
          style={{ width: `${(unpaid / total) * 100}%` }}
        />
        <div
          className="admin-split-seg-refunded"
          style={{ width: `${(refunded / total) * 100}%` }}
        />
      </div>

      <div className="admin-analytics-metrics-list">
        <div className="admin-analytics-metric-row">
          <span>Paid</span>
          <strong>{formatCurrency(paid)}</strong>
        </div>
        <div className="admin-analytics-metric-row">
          <span>Unpaid (active)</span>
          <strong>{formatCurrency(unpaid)}</strong>
        </div>
        <div className="admin-analytics-metric-row">
          <span>Refunded</span>
          <strong>{formatCurrency(refunded)}</strong>
        </div>
      </div>
    </article>
  );
}

function OperationsInsightsCard({ cohort, unavailableDishes, seatingHeatmap }) {
  const firstTime = Number(cohort?.first_time ?? 0);
  const returning = Number(cohort?.returning_guests ?? 0);
  const dishes = Array.isArray(unavailableDishes) ? unavailableDishes : [];
  const slots = Array.isArray(seatingHeatmap) ? seatingHeatmap : [];

  return (
    <article className="admin-analytics-card">
      <div className="admin-analytics-card-heading">
        <h3>Guest Cohort & Menu Alerts</h3>
        <p>Repeat bookings, unavailable items, and busy seating slots.</p>
      </div>

      <div className="admin-cohort-grid">
        <div className="admin-cohort-box">
          <span>First-time guests</span>
          <strong>{firstTime}</strong>
        </div>
        <div className="admin-cohort-box">
          <span>Returning guests</span>
          <strong>{returning}</strong>
        </div>
      </div>

      {dishes.length > 0 && (
        <div className="admin-alert-list" style={{ marginBottom: 12 }}>
          {dishes.map((dish) => (
            <div className="admin-alert-item" key={dish.id ?? dish.name}>
              <span>{dish.name} (unavailable)</span>
              <span className="admin-alert-badge">
                {Number(dish.orders_count || 0)} orders
              </span>
            </div>
          ))}
        </div>
      )}

      {slots.length > 0 ? (
        <div className="admin-heatmap-list">
          {slots.slice(0, 4).map((slot, idx) => (
            <div
              className="admin-heatmap-row"
              key={`${slot.seating}-${slot.hour_slot}-${idx}`}
            >
              <span>
                {slot.seating} · {slot.hour_slot || "--"}:00
              </span>
              <strong>{Number(slot.count || 0)} bookings</strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="admin-analytics-empty">
          No seating slot peaks recorded yet.
        </p>
      )}
    </article>
  );
}

function AdminDashboardInner() {
  const [activeSection, setActiveSection] = useState("Overview");

  const { theme, accent, setAccent, toggleTheme, rootProps } = useTheme();
  const toast = useToast();
  const [paletteOpen, setPaletteOpen] = useState(false);
  useCommandK(setPaletteOpen);

  const [overviewTab, setOverviewTab] = useState("summary");
  const [admin, setAdmin] = useState(null);
  const [status, setStatus] = useState("checking");
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [statsError, setStatsError] = useState("");
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsRefresh, setStatsRefresh] = useState(0);

  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const [isPollingNow, setIsPollingNow] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const pollInFlightRef = useRef(false);
  const pollAbortRef = useRef(null);

  const [reservations, setReservations] = useState([]);
  const [reservationSearch, setReservationSearch] = useState("");
  const [reservationStatusFilter, setReservationStatusFilter] = useState("all");
  const [reservationsPage, setReservationsPage] = useState(1);

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [reservationsLoading, setReservationsLoading] = useState(false);
  const [reservationsError, setReservationsError] = useState("");
  const [reservationRefresh, setReservationRefresh] = useState(0);

  const [updatingReservationId, setUpdatingReservationId] = useState(null);
  const [updateMessage, setUpdateMessage] = useState("");
  const [updateError, setUpdateError] = useState("");

  const [selectedReservation, setSelectedReservation] = useState(null);

  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerStatusFilter, setCustomerStatusFilter] = useState("all");
  const [customersPage, setCustomersPage] = useState(1);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState("");
  const [customerRefresh, setCustomerRefresh] = useState(0);

  const [updatingCustomerId, setUpdatingCustomerId] = useState(null);
  const [customerUpdateMessage, setCustomerUpdateMessage] = useState("");
  const [customerUpdateError, setCustomerUpdateError] = useState("");

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerDetails, setCustomerDetails] = useState(null);
  const [customerDetailsLoading, setCustomerDetailsLoading] = useState(false);
  const [customerDetailsError, setCustomerDetailsError] = useState("");

  const [activityLogs, setActivityLogs] = useState([]);
  const [activityEntityFilter, setActivityEntityFilter] = useState("all");
  const [activitySearch, setActivitySearch] = useState("");
  const [activityPage, setActivityPage] = useState(1);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [activityRefresh, setActivityRefresh] = useState(0);

  const prefetchSection = useCallback((sectionName) => {
    if (sectionName === "Analytics") {
      void import("./AdminAnalytics");
    } else if (sectionName === "Orders") {
      void import("./OrderManagement");
    } else if (sectionName === "Menu Management") {
      void import("./MenuManagement");
    }
  }, []);

  const handleLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch(`${API}/logout.php`, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      });
    } catch {
      // Still redirect to clear client state
    } finally {
      window.location.replace("/Login");
    }
  }, [loggingOut]);

  const syncLiveStats = useCallback(
    async ({ silent = true } = {}) => {
      if (status !== "authorized") return;
      if (pollInFlightRef.current) return;

      pollInFlightRef.current = true;
      if (!silent) setIsPollingNow(true);

      const controller = new AbortController();
      pollAbortRef.current = controller;

      try {
        const response = await fetch(`${API}/dashboard-stats.php`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        const data = await response.json();

        if (response.ok && data?.success === true && data.stats) {
          setStats(data.stats);
          if (data.analytics) {
            setAnalytics(data.analytics);
          }
          setStatsError("");
          setLastSyncedAt(new Date());
        }
      } catch (err) {
        if (err?.name !== "AbortError" && !silent) {
          toast({ message: "Could not refresh live counts." });
        }
      } finally {
        if (pollAbortRef.current === controller) {
          pollAbortRef.current = null;
        }
        pollInFlightRef.current = false;
        if (!silent) setIsPollingNow(false);
      }
    },
    [status, toast],
  );

  useEffect(() => {
    if (status !== "authorized" || !autoRefreshEnabled) {
      pollAbortRef.current?.abort();
      return;
    }

    const tick = () => {
      if (document.visibilityState === "hidden") return;
      syncLiveStats({ silent: true });
    };

    const intervalId = window.setInterval(tick, AUTO_REFRESH_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncLiveStats({ silent: true });
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      pollAbortRef.current?.abort();
    };
  }, [status, autoRefreshEnabled, syncLiveStats]);

  useEffect(() => {
    if (!selectedReservation && !selectedCustomer) return;

    function onKeyDown(event) {
      if (event.key === "Escape") {
        setSelectedReservation(null);
        setSelectedCustomer(null);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedReservation, selectedCustomer]);

  useEffect(() => {
    setReservationsPage(1);
  }, [reservationSearch, reservationStatusFilter, startDate, endDate]);

  useEffect(() => {
    setCustomersPage(1);
  }, [customerSearch, customerStatusFilter]);

  useEffect(() => {
    setActivityPage(1);
  }, [activitySearch, activityEntityFilter]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      try {
        const response = await fetch(`${API}/admin-auth.php`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        const data = await response.json();

        if (!response.ok || data.success !== true || !data.admin) {
          setStatus("denied");
          setError(
            data.message || "Administrator access could not be verified.",
          );
          return;
        }

        setAdmin(data.admin);
        setStatus("authorized");
      } catch (err) {
        if (err.name === "AbortError") return;

        setStatus("error");
        setError(
          "Could not contact the PHP server. Check Apache and the API URL.",
        );
        return;
      }

      if (controller.signal.aborted) return;

      setStatsLoading(true);
      setStatsError("");

      try {
        const response = await fetch(`${API}/dashboard-stats.php`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        const data = await response.json();

        if (!response.ok || data.success !== true || !data.stats) {
          setStatsError(data.message || "Could not load dashboard statistics.");
          return;
        }

        setStats(data.stats);
        setAnalytics(data.analytics || null);
        setLastSyncedAt(new Date());
      } catch (err) {
        if (err.name === "AbortError") return;

        setStatsError(
          "Could not load dashboard statistics. Check your PHP API.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setStatsLoading(false);
        }
      }
    }

    loadDashboard();

    return () => controller.abort();
  }, [statsRefresh]);

  useEffect(() => {
    if (
      status !== "authorized" ||
      (activeSection !== "Reservations" && activeSection !== "Overview")
    ) {
      return;
    }

    const controller = new AbortController();

    async function loadReservations() {
      setReservationsLoading(true);
      setReservationsError("");

      try {
        const response = await fetch(`${API}/admin-reservations.php`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        const data = await response.json();

        if (!response.ok || data.success !== true) {
          setReservationsError(data.message || "Could not load reservations.");
          return;
        }

        if (!Array.isArray(data.reservations)) {
          setReservationsError(
            "The server returned an invalid reservations list.",
          );
          return;
        }

        setReservations(data.reservations);
      } catch (err) {
        if (err.name === "AbortError") return;

        setReservationsError(
          "Could not contact the reservations API. Check Apache and try again.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setReservationsLoading(false);
        }
      }
    }

    loadReservations();

    return () => controller.abort();
  }, [status, activeSection, reservationRefresh]);

  useEffect(() => {
    if (status !== "authorized" || activeSection !== "Customers") {
      return;
    }

    const controller = new AbortController();

    async function loadCustomers() {
      setCustomersLoading(true);
      setCustomersError("");

      try {
        const response = await fetch(`${API}/admin-customers.php`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        const data = await response.json();

        if (!response.ok || data.success !== true) {
          setCustomersError(data.message || "Could not load customers.");
          return;
        }

        if (!Array.isArray(data.customers)) {
          setCustomersError("The server returned an invalid customers list.");
          return;
        }

        setCustomers(data.customers);
      } catch (err) {
        if (err.name === "AbortError") return;

        setCustomersError(
          "Could not contact the customers API. Check Apache and try again.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setCustomersLoading(false);
        }
      }
    }

    loadCustomers();

    return () => controller.abort();
  }, [status, activeSection, customerRefresh]);

  useEffect(() => {
    if (status !== "authorized" || activeSection !== "Activity Log") {
      return;
    }

    const controller = new AbortController();

    async function loadActivityLogs() {
      setActivityLoading(true);
      setActivityError("");

      try {
        const params = new URLSearchParams({
          entity_type: activityEntityFilter,
          limit: "100",
        });

        const response = await fetch(
          `${API}/admin-activity-logs.php?${params.toString()}`,
          {
            method: "GET",
            credentials: "include",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (
          !response.ok ||
          data.success !== true ||
          !Array.isArray(data.logs)
        ) {
          setActivityError(data.message || "Could not load activity logs.");
          return;
        }

        setActivityLogs(data.logs);
      } catch (err) {
        if (err.name === "AbortError") return;
        setActivityError("Could not contact the activity log API.");
      } finally {
        if (!controller.signal.aborted) {
          setActivityLoading(false);
        }
      }
    }

    loadActivityLogs();

    return () => controller.abort();
  }, [status, activeSection, activityEntityFilter, activityRefresh]);

  useEffect(() => {
    if (!selectedCustomer?.id) return;

    const controller = new AbortController();

    async function loadCustomerDetails() {
      setCustomerDetails(null);
      setCustomerDetailsLoading(true);
      setCustomerDetailsError("");

      try {
        const response = await fetch(
          `${API}/admin-customer-details.php?id=${encodeURIComponent(selectedCustomer.id)}`,
          {
            method: "GET",
            credentials: "include",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (!response.ok || data.success !== true) {
          setCustomerDetailsError(
            data.message || "Could not load customer details.",
          );
          return;
        }

        if (!data.customer || !Array.isArray(data.reservations)) {
          setCustomerDetailsError(
            "The server returned invalid customer details.",
          );
          return;
        }

        setCustomerDetails(data);
      } catch (err) {
        if (err.name === "AbortError") return;

        setCustomerDetailsError(
          "Could not contact the customer details API. Check Apache and try again.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setCustomerDetailsLoading(false);
        }
      }
    }

    loadCustomerDetails();

    return () => controller.abort();
  }, [selectedCustomer]);

  async function updateReservationStatus(id, newStatus) {
    const previousStatus = reservations.find(
      (reservation) => Number(reservation.id) === Number(id),
    )?.status;

    setUpdatingReservationId(id);
    setUpdateMessage("");
    setUpdateError("");

    try {
      const response = await fetch(`${API}/admin-update-reservation.php`, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: Number(id),
          status: newStatus,
        }),
      });

      const data = await response.json();

      if (!response.ok || data.success !== true) {
        setUpdateError(data.message || "Could not update this reservation.");
        return;
      }

      toast({
        message: `Reservation #${id} marked ${newStatus}`,
        undo:
          previousStatus && previousStatus !== newStatus
            ? () => updateReservationStatus(id, previousStatus)
            : undefined,
      });

      setReservationRefresh((value) => value + 1);
      setStatsRefresh((value) => value + 1);
    } catch {
      setUpdateError(
        "Could not contact the server. Check Apache and try again.",
      );
    } finally {
      setUpdatingReservationId(null);
    }
  }

  async function updateCustomerAccountStatus(customer, newStatus) {
    const action = newStatus === "inactive" ? "deactivate" : "reactivate";

    const confirmed = window.confirm(
      `Are you sure you want to ${action} ${customer.name}'s account?`,
    );

    if (!confirmed) return;

    const previousStatus = customer.account_status || "active";

    setUpdatingCustomerId(customer.id);
    setCustomerUpdateMessage("");
    setCustomerUpdateError("");

    try {
      const response = await fetch(`${API}/admin-update-customer-status.php`, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          customer_id: Number(customer.id),
          account_status: newStatus,
        }),
      });

      const data = await response.json();

      if (!response.ok || data.success !== true) {
        setCustomerUpdateError(
          data.message || "Could not update this customer account.",
        );
        return;
      }

      setCustomers((currentCustomers) =>
        currentCustomers.map((item) =>
          Number(item.id) === Number(customer.id)
            ? { ...item, account_status: newStatus }
            : item,
        ),
      );

      setCustomerUpdateMessage(
        `${customer.name}: ${data.message || "Account status updated."}`,
      );

      setSelectedCustomer((current) =>
        current && Number(current.id) === Number(customer.id)
          ? { ...current, account_status: newStatus }
          : current,
      );

      toast({
        message: `${customer.name}'s account is now ${newStatus}`,
        undo: () =>
          updateCustomerAccountStatus(
            { ...customer, account_status: newStatus },
            previousStatus,
          ),
      });
    } catch {
      setCustomerUpdateError(
        "Could not contact the server. Check Apache and try again.",
      );
    } finally {
      setUpdatingCustomerId(null);
    }
  }

  const menuItems = [
    { name: "Overview", icon: "▦" },
    { name: "Analytics", icon: "◔" },
    { name: "Reservations", icon: "▤" },
    { name: "Orders", icon: "🛒" },
    { name: "Customers", icon: "♙" },
    { name: "Menu Management", icon: "♨" },
    { name: "Activity Log", icon: "◷" },
  ];

  const overviewTabs = [
    { key: "summary", label: "Summary" },
    { key: "reservations", label: "Reservations & Customers" },
    { key: "food", label: "Food & Sales" },
  ];

  const totalRes = Number(stats?.totalReservations) || 0;
  const confirmedRes = Number(stats?.confirmedReservations) || 0;
  const completedRes = Number(stats?.completedReservations) || 0;
  const cancelledRes = Number(stats?.cancelledReservations) || 0;
  const totalOrders = Number(stats?.totalOrders) || 0;
  const paidRevenue = Number(stats?.paidRevenue) || 0;
  const avgOrderValue = totalOrders > 0 ? paidRevenue / totalOrders : 0;

  const extraKpis = [
    {
      label: "Confirmation rate",
      value: formatPercent(confirmedRes + completedRes, totalRes),
      note: `${confirmedRes + completedRes} of ${totalRes} bookings`,
    },
    {
      label: "Cancellation rate",
      value: formatPercent(cancelledRes, totalRes),
      note: `${cancelledRes} cancelled bookings`,
    },
    {
      label: "Avg. order value",
      value: formatCurrency(avgOrderValue),
      note: "Paid revenue / total orders",
    },
    {
      label: "Bookings / customer",
      value:
        (Number(stats?.registeredCustomers) || 0) > 0
          ? (totalRes / Number(stats.registeredCustomers)).toFixed(1)
          : "0.0",
      note: "Average reservations per guest",
    },
  ];

  const overviewStats = [
    {
      label: "Total Reservations",
      value: stats?.totalReservations,
      icon: "▤",
      description: "All reservation records",
    },
    {
      label: "Pending Reservations",
      value: stats?.pendingReservations,
      icon: "◷",
      description: "Awaiting confirmation",
    },
    {
      label: "Registered Customers",
      value: stats?.registeredCustomers,
      icon: "♙",
      description: "Non-admin user accounts",
    },
    {
      label: "Total Orders",
      value: stats?.totalOrders,
      icon: "🛒",
      description: "All recorded orders",
    },
    {
      label: "Pending Orders",
      value: stats?.pendingOrders,
      icon: "◷",
      description: "Awaiting preparation",
    },
    {
      label: "Paid Revenue",
      value:
        typeof stats?.paidRevenue === "number"
          ? formatCurrency(stats.paidRevenue)
          : null,
      icon: "KSh",
      description: "Paid, non-cancelled orders",
    },
  ];

  const reservationStatusStats = [
    {
      label: "Pending",
      value: stats?.pendingReservations,
      className: "pending",
    },
    {
      label: "Confirmed",
      value: stats?.confirmedReservations,
      className: "confirmed",
    },
    {
      label: "Cancelled",
      value: stats?.cancelledReservations,
      className: "cancelled",
    },
    {
      label: "Completed",
      value: stats?.completedReservations,
      className: "completed",
    },
  ];

  const pendingQueue = reservations
    .filter((r) => String(r.status || "pending").toLowerCase() === "pending")
    .slice(0, 5);

  const searchTerm = reservationSearch.trim().toLowerCase();
  const dateRangeInvalid = Boolean(startDate && endDate) && startDate > endDate;

  const filteredReservations = useMemo(
    () =>
      reservations.filter((reservation) => {
        const name = String(reservation.name || "").toLowerCase();
        const email = String(reservation.email || "").toLowerCase();
        const reservationStatus = String(
          reservation.status || "pending",
        ).toLowerCase();
        const reservationDate = String(reservation.reservation_date || "");

        const matchesSearch =
          name.includes(searchTerm) || email.includes(searchTerm);

        const matchesStatus =
          reservationStatusFilter === "all" ||
          reservationStatus === reservationStatusFilter;

        const matchesStartDate = !startDate || reservationDate >= startDate;
        const matchesEndDate = !endDate || reservationDate <= endDate;

        return (
          !dateRangeInvalid &&
          matchesSearch &&
          matchesStatus &&
          matchesStartDate &&
          matchesEndDate
        );
      }),
    [
      reservations,
      searchTerm,
      reservationStatusFilter,
      startDate,
      endDate,
      dateRangeInvalid,
    ],
  );

  const reservationsTotalPages = Math.max(
    1,
    Math.ceil(filteredReservations.length / PAGE_SIZE),
  );
  const safeReservationsPage = Math.min(
    reservationsPage,
    reservationsTotalPages,
  );
  const pagedReservations = useMemo(() => {
    const start = (safeReservationsPage - 1) * PAGE_SIZE;
    return filteredReservations.slice(start, start + PAGE_SIZE);
  }, [filteredReservations, safeReservationsPage]);

  function handleExportReservations() {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const rows = filteredReservations.map((r) => ({
      id: r.id,
      guest_name: r.name ?? "",
      email: r.email ?? "",
      phone: r.phone ?? "",
      reservation_date: r.reservation_date ?? "",
      reservation_time: r.reservation_time ?? "",
      party_size: r.party_size ?? "",
      seating: r.seating ?? "",
      status: r.status ?? "pending",
      notes: r.notes ?? "",
      created_at: r.created_at ?? "",
    }));

    downloadCsv(`ember-house-reservations-${dateStamp}.csv`, rows);
    toast({ message: `Exported ${rows.length} reservations to CSV` });
  }

  const customerSearchTerm = customerSearch.trim().toLowerCase();

  const filteredCustomers = useMemo(
    () =>
      customers.filter((customer) => {
        const name = String(customer.name || "").toLowerCase();
        const email = String(customer.email || "").toLowerCase();
        const accountStatus = String(
          customer.account_status || "active",
        ).toLowerCase();

        const matchesSearch =
          name.includes(customerSearchTerm) ||
          email.includes(customerSearchTerm);

        const matchesStatus =
          customerStatusFilter === "all" ||
          accountStatus === customerStatusFilter;

        return matchesSearch && matchesStatus;
      }),
    [customers, customerSearchTerm, customerStatusFilter],
  );

  const customersTotalPages = Math.max(
    1,
    Math.ceil(filteredCustomers.length / PAGE_SIZE),
  );
  const safeCustomersPage = Math.min(customersPage, customersTotalPages);
  const pagedCustomers = useMemo(() => {
    const start = (safeCustomersPage - 1) * PAGE_SIZE;
    return filteredCustomers.slice(start, start + PAGE_SIZE);
  }, [filteredCustomers, safeCustomersPage]);

  function handleExportCustomers() {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const rows = filteredCustomers.map((c) => ({
      id: c.id,
      name: c.name ?? "",
      email: c.email ?? "",
      account_status: c.account_status ?? "active",
      reservation_count: Number(c.reservation_count || 0),
      created_at: c.created_at ?? "",
    }));

    downloadCsv(`ember-house-customers-${dateStamp}.csv`, rows);
    toast({ message: `Exported ${rows.length} customers to CSV` });
  }

  const activityQuery = activitySearch.trim().toLowerCase();

  const filteredActivityLogs = useMemo(
    () =>
      activityLogs.filter((entry) => {
        if (!activityQuery) return true;
        const hay = [
          entry.admin_name,
          entry.admin_email,
          entry.action,
          entry.entity_type,
          entry.entity_id,
          entry.description,
          entry.ip_address,
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(activityQuery);
      }),
    [activityLogs, activityQuery],
  );

  const auditTotalPages = Math.max(
    1,
    Math.ceil(filteredActivityLogs.length / PAGE_SIZE),
  );
  const safeAuditPage = Math.min(activityPage, auditTotalPages);
  const pagedActivityLogs = useMemo(() => {
    const start = (safeAuditPage - 1) * PAGE_SIZE;
    return filteredActivityLogs.slice(start, start + PAGE_SIZE);
  }, [filteredActivityLogs, safeAuditPage]);

  function handleExportActivityLogs() {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const rows = filteredActivityLogs.map((entry) => ({
      id: entry.id,
      admin_name: entry.admin_name ?? "",
      admin_email: entry.admin_email ?? "",
      action: entry.action ?? "",
      entity_type: entry.entity_type ?? "",
      entity_id: entry.entity_id ?? "",
      description: entry.description ?? "",
      ip_address: entry.ip_address ?? "",
      created_at: entry.created_at ?? "",
    }));

    downloadCsv(`ember-house-activity-log-${dateStamp}.csv`, rows);
    toast({ message: `Exported ${rows.length} audit entries to CSV` });
  }

  if (status !== "authorized") {
    return (
      <main className="admin-gate">
        <section className="admin-gate-card">
          <div className="admin-brand-icon">E</div>

          <h1>
            {status === "checking"
              ? "Verifying access"
              : status === "denied"
                ? "Administrator access required"
                : "Connection problem"}
          </h1>

          <p>
            {status === "checking"
              ? "Please wait while we verify your administrator session."
              : error}
          </p>

          {status === "denied" && (
            <button
              type="button"
              className="admin-primary-button"
              onClick={() => {
                window.location.replace("/Login");
              }}
            >
              Go to login
            </button>
          )}

          {status === "error" && (
            <button
              type="button"
              className="admin-primary-button"
              onClick={() => setStatsRefresh((value) => value + 1)}
            >
              Try again
            </button>
          )}
        </section>
      </main>
    );
  }

  return (
    <div className="admin-dashboard" {...rootProps}>
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <span className="admin-brand-icon">E</span>

          <div>
            <h2>EMBER HOUSE</h2>
            <p>ADMINISTRATION</p>
          </div>
        </div>

        <p className="admin-nav-label">WORKSPACE</p>

        <nav className="admin-nav">
          {menuItems.map((item) => {
            const badgeCount =
              item.name === "Reservations"
                ? Number(stats?.pendingReservations || 0)
                : item.name === "Orders"
                  ? Number(stats?.pendingOrders || 0)
                  : 0;

            return (
              <button
                key={item.name}
                type="button"
                className={activeSection === item.name ? "active" : ""}
                onMouseEnter={() => prefetchSection(item.name)}
                onFocus={() => prefetchSection(item.name)}
                onClick={() => {
                  setActiveSection(item.name);

                  if (item.name === "Overview" || item.name === "Analytics") {
                    syncLiveStats({ silent: true });
                  }
                }}
              >
                <span className="admin-nav-icon">{item.icon}</span>
                <span>{item.name}</span>
                {badgeCount > 0 && (
                  <span className="admin-nav-badge">{badgeCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="admin-sidebar-bottom">
          <p>EMBER HOUSE</p>
          <span>Wood-fired dining</span>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <p className="admin-eyebrow">MANAGEMENT PORTAL</p>
            <h1>{activeSection}</h1>
          </div>

          <div className="admin-topbar-actions">
            <div className="admin-live-sync">
              <button
                type="button"
                className={`admin-live-toggle ${
                  autoRefreshEnabled ? "is-live" : "is-paused"
                }`}
                onClick={() => {
                  const next = !autoRefreshEnabled;
                  setAutoRefreshEnabled(next);
                  if (next) {
                    syncLiveStats({ silent: false });
                  }
                }}
                aria-pressed={autoRefreshEnabled}
                title={
                  autoRefreshEnabled
                    ? "Pause 30s auto-refresh"
                    : "Resume 30s auto-refresh"
                }
              >
                <span className="admin-live-dot" aria-hidden="true" />
                <span>{autoRefreshEnabled ? "Live 30s" : "Paused"}</span>
              </button>

              {lastSyncedAt && (
                <span className="admin-live-timestamp">
                  {isPollingNow
                    ? "Syncing..."
                    : `Synced ${lastSyncedAt.toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}`}
                </span>
              )}
            </div>

            <button
              type="button"
              className="admin-primary-button"
              onClick={() => setPaletteOpen(true)}
            >
              Search (Ctrl K)
            </button>

            <AccentPicker accent={accent} onChange={setAccent} />
            <ThemeToggle theme={theme} onToggle={toggleTheme} />

            <button
              type="button"
              className="admin-secondary-button"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? "Signing out..." : "Sign out"}
            </button>

            <div className="admin-profile">
              <div className="admin-avatar">
                {(admin?.name || "A").charAt(0).toUpperCase()}
              </div>

              <div>
                <strong>{admin?.name || "Administrator"}</strong>
                <span>{admin?.email || "Ember House"}</span>
              </div>
            </div>
          </div>
        </header>

        <section className="admin-content">
          <div className="admin-section-fade" key={activeSection}>
            {activeSection === "Overview" && (
              <>
                <div className="admin-welcome">
                  <div>
                    <p className="admin-eyebrow">YOUR RESTAURANT AT A GLANCE</p>
                    <h2>Welcome to Ember House.</h2>
                    <p>Manage your restaurant operations from one place.</p>
                  </div>

                  <span className="admin-fire">♨</span>
                </div>

                <div className="admin-section-heading">
                  <h2>Overview</h2>

                  <span>
                    {statsLoading
                      ? "Loading live figures..."
                      : stats
                        ? "Live figures from your database"
                        : "Statistics unavailable"}
                  </span>

                  <button
                    type="button"
                    className="admin-primary-button"
                    onClick={() => {
                      setStatsRefresh((value) => value + 1);
                      setReservationRefresh((value) => value + 1);
                    }}
                    disabled={statsLoading}
                  >
                    {statsLoading ? "Refreshing..." : "Refresh statistics"}
                  </button>
                </div>

                {statsError && (
                  <div role="alert" className="admin-panel">
                    <p>{statsError}</p>

                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() => setStatsRefresh((value) => value + 1)}
                      disabled={statsLoading}
                    >
                      Try again
                    </button>
                  </div>
                )}

                <div
                  className="admin-tabs"
                  role="tablist"
                  aria-label="Overview sections"
                >
                  {overviewTabs.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={overviewTab === tab.key}
                      className={
                        overviewTab === tab.key
                          ? "admin-tab active"
                          : "admin-tab"
                      }
                      onClick={() => setOverviewTab(tab.key)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {overviewTab === "summary" && (
                  <div className="admin-tab-panel">
                    <div className="admin-stats">
                      {overviewStats.map((item) => (
                        <article className="admin-stat-card" key={item.label}>
                          <span className="admin-stat-icon">{item.icon}</span>
                          <p>{item.label}</p>

                          <h3>
                            {typeof item.value === "number" ? (
                              <CountUp value={item.value} />
                            ) : item.value ? (
                              item.value
                            ) : statsLoading ? (
                              <Skeleton w={70} h={28} />
                            ) : (
                              "—"
                            )}
                          </h3>

                          <span>{item.description}</span>
                        </article>
                      ))}
                    </div>

                    <section className="admin-kpi-mini-grid">
                      {extraKpis.map((kpi) => (
                        <article
                          className="admin-kpi-mini-card"
                          key={kpi.label}
                        >
                          <span>{kpi.label}</span>
                          <strong>{kpi.value}</strong>
                          <small>{kpi.note}</small>
                        </article>
                      ))}
                    </section>

                    <section className="admin-panel">
                      <div className="admin-panel-heading">
                        <div>
                          <h2>Pending Reservations Queue</h2>
                          <p>
                            Confirm or review the latest bookings awaiting
                            action.
                          </p>
                        </div>

                        <button
                          type="button"
                          className="admin-secondary-button"
                          onClick={() => setActiveSection("Reservations")}
                        >
                          View all
                        </button>
                      </div>

                      {pendingQueue.length === 0 ? (
                        <p className="admin-analytics-empty">
                          No pending reservations right now.
                        </p>
                      ) : (
                        <div className="admin-reservations-table-wrap">
                          <table className="admin-reservations-table">
                            <thead>
                              <tr>
                                <th>Guest</th>
                                <th>Date & Time</th>
                                <th>Party</th>
                                <th>Seating</th>
                                <th>Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {pendingQueue.map((r) => (
                                <tr key={r.id}>
                                  <td>
                                    <strong>{r.name || "—"}</strong>
                                    <br />
                                    <span>{r.phone || r.email || "—"}</span>
                                  </td>
                                  <td>
                                    {formatReservationDate(r.reservation_date)}{" "}
                                    · {r.reservation_time || "—"}
                                  </td>
                                  <td>{r.party_size ?? "—"}</td>
                                  <td>{r.seating || "—"}</td>
                                  <td>
                                    <div className="admin-panel-actions">
                                      <button
                                        type="button"
                                        className="admin-primary-button"
                                        disabled={
                                          updatingReservationId === r.id
                                        }
                                        onClick={() =>
                                          updateReservationStatus(
                                            r.id,
                                            "confirmed",
                                          )
                                        }
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        className="admin-secondary-button"
                                        onClick={() =>
                                          setSelectedReservation(r)
                                        }
                                      >
                                        Details
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>

                    {Array.isArray(analytics?.ordersPerHour) && (
                      <BusyHours counts={analytics.ordersPerHour} />
                    )}

                    <section className="admin-panel">
                      <div className="admin-panel-heading">
                        <div>
                          <h2>Reservation Status</h2>
                          <p>A breakdown of all reservation records.</p>
                        </div>
                      </div>

                      <div className="admin-status-summary">
                        {reservationStatusStats.map((item) => (
                          <article
                            className={`admin-status-card status-${item.className}`}
                            key={item.label}
                          >
                            <span>{item.label}</span>
                            <h3>
                              {typeof item.value === "number" ? (
                                <CountUp value={item.value} />
                              ) : statsLoading ? (
                                <Skeleton w={50} h={24} />
                              ) : (
                                "—"
                              )}
                            </h3>
                          </article>
                        ))}
                      </div>
                    </section>
                  </div>
                )}

                {overviewTab === "reservations" && (
                  <div className="admin-tab-panel">
                    <section className="admin-panel admin-analytics-section">
                      <div className="admin-panel-heading">
                        <div>
                          <h2>Reservation & Customer Analytics</h2>
                          <p>
                            Reservation and customer activity from your
                            database.
                          </p>
                        </div>
                      </div>

                      {analytics ? (
                        <div className="admin-analytics-grid">
                          <AnalyticsChart
                            title="Daily Reservations"
                            description="Reservations recorded over the last seven days."
                            items={analytics.dailyReservations}
                            labelKey="date"
                            formatLabel={formatAnalyticsDate}
                            emptyMessage="No reservations recorded in the last seven days."
                          />

                          <AnalyticsChart
                            title="Monthly Reservations"
                            description="Reservation records over the last six months."
                            items={analytics.monthlyReservations}
                            labelKey="month"
                            formatLabel={formatAnalyticsMonth}
                            emptyMessage="No reservations recorded in this period."
                          />

                          <AnalyticsChart
                            title="New Customers"
                            description="Customer registrations over the last six months."
                            items={analytics.monthlyCustomers}
                            labelKey="month"
                            formatLabel={formatAnalyticsMonth}
                            emptyMessage="No new customer registrations in this period."
                          />

                          <article className="admin-analytics-card">
                            <div className="admin-analytics-card-heading">
                              <h3>Booking Health Summary</h3>
                              <p>
                                Conversion and retention ratios from current
                                records.
                              </p>
                            </div>
                            <div className="admin-analytics-metrics-list">
                              <div className="admin-analytics-metric-row">
                                <span>Confirmation rate</span>
                                <strong>
                                  {formatPercent(
                                    confirmedRes + completedRes,
                                    totalRes,
                                  )}
                                </strong>
                              </div>
                              <div className="admin-analytics-metric-row">
                                <span>Completion rate</span>
                                <strong>
                                  {formatPercent(completedRes, totalRes)}
                                </strong>
                              </div>
                              <div className="admin-analytics-metric-row">
                                <span>Upcoming (7 days)</span>
                                <strong>
                                  {Number(analytics.upcomingTotal) || 0}
                                </strong>
                              </div>
                            </div>
                          </article>
                        </div>
                      ) : (
                        <p className="admin-analytics-empty">
                          {statsLoading
                            ? "Loading analytics..."
                            : "Analytics data is not available."}
                        </p>
                      )}
                    </section>
                  </div>
                )}

                {overviewTab === "food" && (
                  <div className="admin-tab-panel">
                    <section className="admin-panel admin-analytics-section">
                      <div className="admin-panel-heading">
                        <div>
                          <h2>Food & Sales Analytics</h2>
                          <p>
                            Dish velocity, order channels, booking days, and
                            revenue trends.
                          </p>
                        </div>
                      </div>

                      {analytics ? (
                        <div className="admin-analytics-grid">
                          <AnalyticsChart
                            title="Best-Selling Dishes"
                            description="Top five dishes by quantity ordered."
                            items={analytics.bestDishes}
                            labelKey="name"
                            valueKey="quantity"
                            formatValue={(value) => `${value} sold`}
                            emptyMessage="No dish sales recorded yet."
                          />

                          <AnalyticsPieChart
                            title="Order Type Breakdown"
                            description="Share of dine-in, takeaway and delivery orders."
                            items={analytics.orderTypes}
                            labelKey="type"
                            emptyMessage="No active orders to analyse yet."
                          />

                          <AnalyticsChart
                            title="Favourite Booking Days"
                            description="Reservations by day of the week."
                            items={analytics.favouriteBookingDays}
                            labelKey="day"
                            emptyMessage="No active reservations to analyse yet."
                          />

                          <AnalyticsChart
                            title="Monthly Paid Revenue"
                            description="Paid, non-cancelled order revenue."
                            items={analytics.monthlyRevenue}
                            labelKey="month"
                            valueKey="revenue"
                            formatLabel={formatAnalyticsMonth}
                            formatValue={formatCurrency}
                            emptyMessage="No paid revenue recorded yet."
                          />

                          <RevenueSplitCard
                            breakdown={analytics.revenueBreakdown}
                            fallbackPaidRevenue={stats?.paidRevenue}
                          />

                          <OperationsInsightsCard
                            cohort={analytics.guestCohort}
                            unavailableDishes={
                              analytics.unavailablePopularDishes
                            }
                            seatingHeatmap={analytics.seatingHeatmap}
                          />
                        </div>
                      ) : (
                        <p className="admin-analytics-empty">
                          {statsLoading
                            ? "Loading sales analytics..."
                            : "Sales analytics are not available."}
                        </p>
                      )}
                    </section>
                  </div>
                )}
              </>
            )}

            {activeSection === "Analytics" && (
              <section className="admin-panel">
                {statsLoading && !stats && (
                  <p role="status">Loading analytics...</p>
                )}

                {statsError && !stats && (
                  <div role="alert">
                    <p>{statsError}</p>
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() => setStatsRefresh((value) => value + 1)}
                    >
                      Try again
                    </button>
                  </div>
                )}

                {stats && analytics && (
                  <Suspense
                    fallback={<p role="status">Loading analytics charts...</p>}
                  >
                    <AdminAnalytics
                      stats={stats}
                      analytics={analytics}
                      onNavigate={(sectionName) => {
                        setActiveSection(sectionName);
                        if (
                          sectionName === "Overview" ||
                          sectionName === "Analytics"
                        ) {
                          syncLiveStats({ silent: true });
                        }
                      }}
                    />
                  </Suspense>
                )}
              </section>
            )}

            {activeSection === "Reservations" && (
              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h2>Reservations</h2>
                    <p>View bookings and manage their status.</p>
                  </div>

                  <div className="admin-panel-actions">
                    <button
                      type="button"
                      className="admin-secondary-button"
                      onClick={handleExportReservations}
                      disabled={
                        reservationsLoading || filteredReservations.length === 0
                      }
                    >
                      Export CSV
                    </button>
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() =>
                        setReservationRefresh((value) => value + 1)
                      }
                      disabled={
                        reservationsLoading || updatingReservationId !== null
                      }
                    >
                      {reservationsLoading ? "Loading..." : "Refresh"}
                    </button>
                  </div>
                </div>

                <div className="admin-reservation-tools">
                  <div className="admin-reservation-search-wrap">
                    <label htmlFor="reservation-search">
                      Search reservations
                    </label>

                    <div className="admin-search-input-container">
                      <span className="admin-search-icon" aria-hidden="true">
                        ⌕
                      </span>

                      <input
                        id="reservation-search"
                        type="search"
                        className="admin-reservation-search"
                        placeholder="Search by guest name or email..."
                        value={reservationSearch}
                        onChange={(event) =>
                          setReservationSearch(event.target.value)
                        }
                      />
                    </div>
                  </div>

                  <div className="admin-reservation-filter-wrap">
                    <label htmlFor="reservation-status-filter">
                      Filter by status
                    </label>

                    <select
                      id="reservation-status-filter"
                      className="admin-reservation-status-filter"
                      value={reservationStatusFilter}
                      onChange={(event) =>
                        setReservationStatusFilter(event.target.value)
                      }
                    >
                      <option value="all">All statuses</option>
                      <option value="pending">Pending</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>

                  <div className="admin-reservation-filter-wrap">
                    <label htmlFor="reservation-start-date">From date</label>
                    <input
                      id="reservation-start-date"
                      type="date"
                      className="admin-reservation-status-filter"
                      value={startDate}
                      onChange={(event) => setStartDate(event.target.value)}
                    />
                  </div>

                  <div className="admin-reservation-filter-wrap">
                    <label htmlFor="reservation-end-date">To date</label>
                    <input
                      id="reservation-end-date"
                      type="date"
                      className="admin-reservation-status-filter"
                      value={endDate}
                      min={startDate || undefined}
                      onChange={(event) => setEndDate(event.target.value)}
                    />
                  </div>

                  <div className="admin-reservation-filter-wrap">
                    <label>Reset date range</label>
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() => {
                        setStartDate("");
                        setEndDate("");
                      }}
                      disabled={!startDate && !endDate}
                    >
                      Clear dates
                    </button>
                  </div>
                </div>

                {dateRangeInvalid && (
                  <p role="alert" className="admin-update-error">
                    The start date cannot be later than the end date.
                  </p>
                )}

                {!reservationsLoading &&
                  !reservationsError &&
                  reservations.length > 0 && (
                    <p className="admin-reservation-result-count">
                      Showing {pagedReservations.length} of{" "}
                      {filteredReservations.length} filtered (
                      {reservations.length} total) reservations
                    </p>
                  )}

                {updateMessage && (
                  <p role="status" className="admin-update-message">
                    {updateMessage}
                  </p>
                )}

                {updateError && (
                  <p role="alert" className="admin-update-error">
                    {updateError}
                  </p>
                )}

                {reservationsError && (
                  <div role="alert" className="admin-panel">
                    <p>{reservationsError}</p>
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() =>
                        setReservationRefresh((value) => value + 1)
                      }
                      disabled={reservationsLoading}
                    >
                      Try again
                    </button>
                  </div>
                )}

                {reservationsLoading && (
                  <p role="status">Loading reservations...</p>
                )}

                {!reservationsLoading &&
                  !reservationsError &&
                  filteredReservations.length === 0 && (
                    <div className="admin-empty-state">
                      <p className="admin-analytics-empty">
                        No reservations match your current filters.
                      </p>
                      {(reservationSearch ||
                        reservationStatusFilter !== "all" ||
                        startDate ||
                        endDate) && (
                        <button
                          type="button"
                          className="admin-secondary-button"
                          onClick={() => {
                            setReservationSearch("");
                            setReservationStatusFilter("all");
                            setStartDate("");
                            setEndDate("");
                          }}
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  )}

                {!reservationsLoading &&
                  !reservationsError &&
                  filteredReservations.length > 0 && (
                    <>
                      <div className="admin-reservations-table-wrap">
                        <table className="admin-reservations-table">
                          <thead>
                            <tr>
                              <th>Guest</th>
                              <th>Date</th>
                              <th>Time</th>
                              <th>Party</th>
                              <th>Seating</th>
                              <th>Status</th>
                              <th>Details</th>
                              <th>Update status</th>
                            </tr>
                          </thead>

                          <tbody>
                            {pagedReservations.map((reservation) => (
                              <tr key={reservation.id}>
                                <td>
                                  <strong>{reservation.name || "—"}</strong>
                                  <br />
                                  <span>{reservation.email || "—"}</span>
                                  <br />
                                  <span>{reservation.phone || "—"}</span>
                                </td>

                                <td>
                                  {formatReservationDate(
                                    reservation.reservation_date,
                                  )}
                                </td>
                                <td>{reservation.reservation_time || "—"}</td>
                                <td>{reservation.party_size ?? "—"}</td>
                                <td>{reservation.seating || "—"}</td>

                                <td>
                                  <span
                                    className={`admin-reservation-status status-${reservation.status || "unknown"}`}
                                  >
                                    {formatStatus(reservation.status)}
                                  </span>
                                </td>

                                <td>
                                  <button
                                    type="button"
                                    className="admin-primary-button"
                                    onClick={() =>
                                      setSelectedReservation(reservation)
                                    }
                                  >
                                    View details
                                  </button>
                                </td>

                                <td>
                                  <select
                                    className={`admin-status-select status-${reservation.status || "unknown"}`}
                                    aria-label={`Update status for reservation ${reservation.id}`}
                                    value={reservation.status || "pending"}
                                    disabled={
                                      reservationsLoading ||
                                      updatingReservationId !== null
                                    }
                                    onChange={(event) =>
                                      updateReservationStatus(
                                        reservation.id,
                                        event.target.value,
                                      )
                                    }
                                  >
                                    <option value="pending">Pending</option>
                                    <option value="confirmed">Confirmed</option>
                                    <option value="cancelled">Cancelled</option>
                                    <option value="completed">Completed</option>
                                  </select>

                                  {updatingReservationId === reservation.id && (
                                    <small
                                      className="admin-saving-status"
                                      role="status"
                                    >
                                      Saving...
                                    </small>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <TablePagination
                        idPrefix="reservations"
                        page={safeReservationsPage}
                        totalItems={filteredReservations.length}
                        pageSize={PAGE_SIZE}
                        onPageChange={setReservationsPage}
                      />
                    </>
                  )}
              </section>
            )}

            {activeSection === "Orders" && (
              <Suspense fallback={<p role="status">Loading orders...</p>}>
                <OrderManagement />
              </Suspense>
            )}

            {activeSection === "Customers" && (
              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h2>Customer Management</h2>
                    <p>View registered customer accounts and their bookings.</p>
                  </div>

                  <div className="admin-panel-actions">
                    <button
                      type="button"
                      className="admin-secondary-button"
                      onClick={handleExportCustomers}
                      disabled={
                        customersLoading || filteredCustomers.length === 0
                      }
                    >
                      Export CSV
                    </button>
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() => setCustomerRefresh((value) => value + 1)}
                      disabled={customersLoading || updatingCustomerId !== null}
                    >
                      {customersLoading ? "Loading..." : "Refresh"}
                    </button>
                  </div>
                </div>

                <div className="admin-reservation-tools">
                  <div className="admin-reservation-search-wrap">
                    <label htmlFor="customer-search">Search customers</label>

                    <div className="admin-search-input-container">
                      <span className="admin-search-icon" aria-hidden="true">
                        ⌕
                      </span>

                      <input
                        id="customer-search"
                        type="search"
                        className="admin-reservation-search"
                        placeholder="Search by customer name or email..."
                        value={customerSearch}
                        onChange={(event) =>
                          setCustomerSearch(event.target.value)
                        }
                      />
                    </div>
                  </div>

                  <div className="admin-reservation-filter-wrap">
                    <label htmlFor="customer-status-filter">
                      Filter by account status
                    </label>

                    <select
                      id="customer-status-filter"
                      className="admin-reservation-status-filter"
                      value={customerStatusFilter}
                      onChange={(event) =>
                        setCustomerStatusFilter(event.target.value)
                      }
                    >
                      <option value="all">All customers</option>
                      <option value="active">Active customers</option>
                      <option value="inactive">Inactive customers</option>
                    </select>
                  </div>
                </div>

                {!customersLoading && !customersError && (
                  <p className="admin-reservation-result-count">
                    Showing {pagedCustomers.length} of{" "}
                    {filteredCustomers.length} filtered ({customers.length}{" "}
                    total) customers
                  </p>
                )}

                {customerUpdateMessage && (
                  <p role="status" className="admin-update-message">
                    {customerUpdateMessage}
                  </p>
                )}

                {customerUpdateError && (
                  <p role="alert" className="admin-update-error">
                    {customerUpdateError}
                  </p>
                )}

                {customersLoading && <p role="status">Loading customers...</p>}

                {!customersLoading &&
                  !customersError &&
                  filteredCustomers.length === 0 && (
                    <div className="admin-empty-state">
                      <p className="admin-analytics-empty">
                        No customers match your current filters.
                      </p>
                      {(customerSearch || customerStatusFilter !== "all") && (
                        <button
                          type="button"
                          className="admin-secondary-button"
                          onClick={() => {
                            setCustomerSearch("");
                            setCustomerStatusFilter("all");
                          }}
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  )}

                {!customersLoading &&
                  !customersError &&
                  filteredCustomers.length > 0 && (
                    <>
                      <div className="admin-reservations-table-wrap">
                        <table className="admin-reservations-table">
                          <thead>
                            <tr>
                              <th>Customer</th>
                              <th>Email address</th>
                              <th>Registered</th>
                              <th>Total reservations</th>
                              <th>Account status</th>
                              <th>Details</th>
                              <th>Account action</th>
                            </tr>
                          </thead>

                          <tbody>
                            {pagedCustomers.map((customer) => {
                              const accountStatus =
                                customer.account_status || "active";

                              const isUpdating =
                                updatingCustomerId === customer.id;

                              return (
                                <tr key={customer.id}>
                                  <td>
                                    <strong>{customer.name || "—"}</strong>
                                  </td>

                                  <td>{customer.email || "—"}</td>
                                  <td>
                                    {formatCreatedAt(customer.created_at)}
                                  </td>

                                  <td>
                                    {Number(customer.reservation_count || 0)}
                                  </td>

                                  <td>
                                    <span
                                      className={`admin-reservation-status status-${accountStatus}`}
                                    >
                                      {formatStatus(accountStatus)}
                                    </span>
                                  </td>

                                  <td>
                                    <button
                                      type="button"
                                      className="admin-primary-button"
                                      onClick={() =>
                                        setSelectedCustomer(customer)
                                      }
                                    >
                                      View details
                                    </button>
                                  </td>

                                  <td>
                                    <button
                                      type="button"
                                      className="admin-primary-button"
                                      disabled={
                                        isUpdating ||
                                        updatingCustomerId !== null
                                      }
                                      onClick={() =>
                                        updateCustomerAccountStatus(
                                          customer,
                                          accountStatus === "active"
                                            ? "inactive"
                                            : "active",
                                        )
                                      }
                                    >
                                      {isUpdating
                                        ? "Updating..."
                                        : accountStatus === "active"
                                          ? "Deactivate"
                                          : "Reactivate"}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <TablePagination
                        idPrefix="customers"
                        page={safeCustomersPage}
                        totalItems={filteredCustomers.length}
                        pageSize={PAGE_SIZE}
                        onPageChange={setCustomersPage}
                      />
                    </>
                  )}
              </section>
            )}

            {activeSection === "Menu Management" && (
              <Suspense fallback={<p role="status">Loading menu...</p>}>
                <MenuManagement />
              </Suspense>
            )}

            {activeSection === "Activity Log" && (
              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h2>Activity Log</h2>
                    <p>
                      Audit trail of administrator updates across bookings,
                      orders, and accounts.
                    </p>
                  </div>

                  <div className="admin-panel-actions">
                    <button
                      type="button"
                      className="admin-secondary-button"
                      onClick={handleExportActivityLogs}
                      disabled={
                        activityLoading || filteredActivityLogs.length === 0
                      }
                    >
                      Export CSV
                    </button>
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() => setActivityRefresh((value) => value + 1)}
                      disabled={activityLoading}
                    >
                      {activityLoading ? "Loading..." : "Refresh"}
                    </button>
                  </div>
                </div>

                <div className="admin-reservation-tools">
                  <div className="admin-reservation-search-wrap">
                    <label htmlFor="activity-search">Search logs</label>
                    <div className="admin-search-input-container">
                      <span className="admin-search-icon" aria-hidden="true">
                        ⌕
                      </span>
                      <input
                        id="activity-search"
                        type="search"
                        className="admin-reservation-search"
                        placeholder="Search by admin, action, ID, or description..."
                        value={activitySearch}
                        onChange={(event) =>
                          setActivitySearch(event.target.value)
                        }
                      />
                    </div>
                  </div>

                  <div className="admin-reservation-filter-wrap">
                    <label htmlFor="activity-entity-filter">Entity type</label>
                    <select
                      id="activity-entity-filter"
                      className="admin-reservation-status-filter"
                      value={activityEntityFilter}
                      onChange={(event) =>
                        setActivityEntityFilter(event.target.value)
                      }
                    >
                      <option value="all">All entities</option>
                      <option value="reservation">Reservations</option>
                      <option value="order">Orders</option>
                      <option value="customer">Customers</option>
                      <option value="menu">Menu</option>
                    </select>
                  </div>
                </div>

                {!activityLoading && !activityError && (
                  <p className="admin-reservation-result-count">
                    Showing {pagedActivityLogs.length} of{" "}
                    {filteredActivityLogs.length} filtered (
                    {activityLogs.length} total) audit entries
                  </p>
                )}

                {activityError && (
                  <div role="alert" className="admin-panel">
                    <p>{activityError}</p>
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() => setActivityRefresh((value) => value + 1)}
                    >
                      Try again
                    </button>
                  </div>
                )}

                {activityLoading && (
                  <p role="status">Loading activity log...</p>
                )}

                {!activityLoading &&
                  !activityError &&
                  filteredActivityLogs.length === 0 && (
                    <div className="admin-empty-state">
                      <p className="admin-analytics-empty">
                        No activity entries match your filters.
                      </p>
                      {(activitySearch || activityEntityFilter !== "all") && (
                        <button
                          type="button"
                          className="admin-secondary-button"
                          onClick={() => {
                            setActivitySearch("");
                            setActivityEntityFilter("all");
                          }}
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  )}

                {!activityLoading &&
                  !activityError &&
                  filteredActivityLogs.length > 0 && (
                    <>
                      <div className="admin-reservations-table-wrap">
                        <table className="admin-reservations-table">
                          <thead>
                            <tr>
                              <th>When</th>
                              <th>Admin</th>
                              <th>Action</th>
                              <th>Target</th>
                              <th>Details</th>
                              <th>IP</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagedActivityLogs.map((entry) => (
                              <tr key={entry.id}>
                                <td>{formatCreatedAt(entry.created_at)}</td>
                                <td>
                                  <strong>{entry.admin_name}</strong>
                                  {entry.admin_email ? (
                                    <>
                                      <br />
                                      <span>{entry.admin_email}</span>
                                    </>
                                  ) : null}
                                </td>
                                <td>
                                  <span
                                    className={`admin-reservation-status ${getActivityBadgeClass(entry)}`}
                                  >
                                    {entry.action}
                                  </span>
                                </td>
                                <td>
                                  {formatStatus(entry.entity_type)}
                                  {entry.entity_id
                                    ? ` #${entry.entity_id}`
                                    : ""}
                                </td>
                                <td>{entry.description || "—"}</td>
                                <td>{entry.ip_address || "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <TablePagination
                        idPrefix="activity-log"
                        page={safeAuditPage}
                        totalItems={filteredActivityLogs.length}
                        pageSize={PAGE_SIZE}
                        onPageChange={setActivityPage}
                      />
                    </>
                  )}
              </section>
            )}
          </div>
        </section>
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={[
          ...menuItems.map((item) => ({
            id: item.name,
            label: item.name,
            hint: "Go to",
            run: () => {
              setActiveSection(item.name);
              if (item.name === "Overview" || item.name === "Analytics") {
                setStatsRefresh((value) => value + 1);
              }
            },
          })),
          {
            id: "print-analytics",
            label: "Print analytics report",
            hint: "PDF",
            run: () => {
              setActiveSection("Analytics");
              window.setTimeout(() => window.print(), 120);
            },
          },
          {
            id: "refresh",
            label: "Refresh statistics",
            run: () => setStatsRefresh((value) => value + 1),
          },
          {
            id: "toggle-polling",
            label: autoRefreshEnabled
              ? "Pause 30s auto-refresh"
              : "Resume 30s auto-refresh",
            run: () => {
              const next = !autoRefreshEnabled;
              setAutoRefreshEnabled(next);
              if (next) syncLiveStats({ silent: false });
            },
          },
          {
            id: "theme",
            label: "Toggle dark mode",
            run: toggleTheme,
          },
          {
            id: "logout",
            label: "Sign out",
            hint: "Session",
            run: handleLogout,
          },
        ]}
      />

      {selectedReservation && (
        <div
          className="admin-details-overlay"
          role="presentation"
          onClick={() => setSelectedReservation(null)}
        >
          <section
            className="admin-details-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reservation-details-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-details-header">
              <div>
                <p className="admin-details-eyebrow">
                  EMBER HOUSE · RESERVATION
                </p>

                <h2 id="reservation-details-title">
                  Reservation #{selectedReservation.id}
                </h2>
              </div>

              <button
                type="button"
                className="admin-details-close"
                aria-label="Close reservation details"
                onClick={() => setSelectedReservation(null)}
              >
                ×
              </button>
            </div>

            <div className="admin-details-status">
              <span
                className={`admin-reservation-status status-${selectedReservation.status || "unknown"}`}
              >
                {formatStatus(selectedReservation.status)}
              </span>
            </div>

            <div className="admin-details-grid">
              {[
                ["Guest name", selectedReservation.name],
                ["Email address", selectedReservation.email],
                ["Phone number", selectedReservation.phone],
                [
                  "Reservation date",
                  formatReservationDate(selectedReservation.reservation_date),
                ],
                ["Reservation time", selectedReservation.reservation_time],
                ["Party size", selectedReservation.party_size],
                ["Seating preference", selectedReservation.seating],
                ["Created on", formatCreatedAt(selectedReservation.created_at)],
              ].map(([label, value]) => (
                <div className="admin-details-field" key={label}>
                  <p>{label}</p>
                  <p>
                    {value === null || value === undefined || value === ""
                      ? "—"
                      : value}
                  </p>
                </div>
              ))}
            </div>

            <div className="admin-details-notes">
              <h3>Special requests / Notes</h3>
              <p>
                {selectedReservation.notes || "No special requests provided."}
              </p>
            </div>

            <div className="admin-details-footer">
              <button
                type="button"
                className="admin-primary-button"
                onClick={() => setSelectedReservation(null)}
              >
                Close details
              </button>
            </div>
          </section>
        </div>
      )}

      {selectedCustomer && (
        <div
          className="admin-details-overlay"
          role="presentation"
          onClick={() => setSelectedCustomer(null)}
        >
          <section
            className="admin-details-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-details-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-details-header">
              <div>
                <p className="admin-details-eyebrow">EMBER HOUSE · CUSTOMER</p>

                <h2 id="customer-details-title">
                  {customerDetails?.customer?.name ||
                    selectedCustomer.name ||
                    "Customer details"}
                </h2>
              </div>

              <button
                type="button"
                className="admin-details-close"
                aria-label="Close customer details"
                onClick={() => setSelectedCustomer(null)}
              >
                ×
              </button>
            </div>

            {customerDetailsLoading && (
              <p role="status">Loading customer details...</p>
            )}

            {customerDetailsError && (
              <div role="alert">
                <p>{customerDetailsError}</p>
              </div>
            )}

            {customerDetails && (
              <>
                <div className="admin-details-grid">
                  {[
                    ["Customer ID", customerDetails.customer.id],
                    ["Full name", customerDetails.customer.name],
                    ["Email address", customerDetails.customer.email],
                    [
                      "Registered on",
                      formatCreatedAt(customerDetails.customer.created_at),
                    ],
                    ["Total reservations", customerDetails.reservation_count],
                    [
                      "Account status",
                      formatStatus(selectedCustomer.account_status || "active"),
                    ],
                  ].map(([label, value]) => (
                    <div className="admin-details-field" key={label}>
                      <p>{label}</p>
                      <p>
                        {value === null || value === undefined || value === ""
                          ? "—"
                          : value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="admin-details-notes">
                  <h3>Reservation History</h3>

                  {customerDetails.reservations.length === 0 ? (
                    <p>This customer has not made any reservations.</p>
                  ) : (
                    <div className="admin-reservations-table-wrap">
                      <table className="admin-reservations-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Time</th>
                            <th>Party</th>
                            <th>Seating</th>
                            <th>Status</th>
                          </tr>
                        </thead>

                        <tbody>
                          {customerDetails.reservations.map((reservation) => (
                            <tr key={reservation.id}>
                              <td>
                                {formatReservationDate(
                                  reservation.reservation_date,
                                )}
                              </td>

                              <td>{reservation.reservation_time || "—"}</td>
                              <td>{reservation.party_size ?? "—"}</td>
                              <td>{reservation.seating || "—"}</td>

                              <td>
                                <span
                                  className={`admin-reservation-status status-${reservation.status || "unknown"}`}
                                >
                                  {formatStatus(reservation.status)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="admin-details-footer">
              <button
                type="button"
                className="admin-primary-button"
                onClick={() => setSelectedCustomer(null)}
              >
                Close details
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  return (
    <ToastProvider>
      <AdminDashboardInner />
    </ToastProvider>
  );
}
