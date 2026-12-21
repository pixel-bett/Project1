import {
  createContext, useCallback, useContext, useEffect,
  useMemo, useRef, useState,
} from "react";
import "./DashboardExtras.css";

/* ---------- Theme + accent ---------- */

export const ACCENTS = {
  ember: "#f15a24",
  saffron: "#e8a317",
  sage: "#4f8a5b",
  plum: "#7a4fd6",
};

const read = (key, fallback) => {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
};

export function useTheme() {
  const [theme, setTheme] = useState(() =>
    read(
      "om-theme",
      window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    )
  );
  const [accent, setAccent] = useState(() => read("om-accent", "ember"));

  useEffect(() => write("om-theme", theme), [theme]);
  useEffect(() => write("om-accent", accent), [accent]);

  const toggleTheme = useCallback(
    () => setTheme((t) => (t === "dark" ? "light" : "dark")),
    []
  );

  return {
    theme,
    accent,
    setAccent,
    toggleTheme,
    // spread onto <div className="admin-dashboard" {...rootProps}>
    rootProps: { "data-theme": theme, "data-accent": accent },
  };
}

export function ThemeToggle({ theme, onToggle }) {
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className="om-theme-toggle"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      onClick={onToggle}
    >
      <span className="om-theme-knob" />
    </button>
  );
}

export function AccentPicker({ accent, onChange }) {
  return (
    <div className="om-accents" role="radiogroup" aria-label="Accent color">
      {Object.entries(ACCENTS).map(([name, hex]) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={accent === name}
          aria-label={name}
          className="om-accent-dot"
          style={{ "--dot": hex }}
          onClick={() => onChange(name)}
        />
      ))}
    </div>
  );
}

/* ---------- Command palette (Ctrl/Cmd + K) ---------- */

export function useCommandK(setOpen) {
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
}

/** commands: [{ id, label, hint?, run }] */
export function CommandPalette({ open, onClose, commands }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? commands.filter((c) => c.label.toLowerCase().includes(q)) : commands;
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => setIndex(0), [query]);

  if (!open) return null;

  const run = (cmd) => {
    if (!cmd) return;
    onClose();
    cmd.run();
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") run(results[index]);
  };

  return (
    <div className="om-palette-backdrop" onMouseDown={onClose}>
      <div
        className="om-palette"
        role="dialog"
        aria-label="Jump to"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <input
          ref={inputRef}
          className="om-palette-input"
          placeholder="Jump to a page or action"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul className="om-palette-list">
          {results.length === 0 && (
            <li className="om-palette-empty">Nothing matches "{query}". Try a page name like Orders or Menu.</li>
          )}
          {results.map((c, i) => (
            <li key={c.id}>
              <button
                type="button"
                className={"om-palette-item" + (i === index ? " is-active" : "")}
                onMouseEnter={() => setIndex(i)}
                onClick={() => run(c)}
              >
                <span>{c.label}</span>
                {c.hint && <span className="om-palette-hint">{c.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ---------- Toasts with Undo ---------- */

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback(
    (id) => setToasts((list) => list.filter((t) => t.id !== id)),
    []
  );

  /** toast({ message, undo?: () => void }) */
  const toast = useCallback(
    ({ message, undo }) => {
      const id = crypto.randomUUID();
      setToasts((list) => [...list, { id, message, undo }]);
      setTimeout(() => dismiss(id), 6000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="om-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="om-toast">
            <span>{t.message}</span>
            {t.undo && (
              <button
                type="button"
                onClick={() => {
                  t.undo();
                  dismiss(t.id);
                }}
              >
                Undo
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------- Count-up number (plays once on mount) ---------- */

export function CountUp({ value, prefix = "", decimals = 0, duration = 700 }) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setShown(value); return; }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min((now - start) / duration, 1);
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return (
    <span>
      {prefix}
      {shown.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </span>
  );
}

/* ---------- Busy-hour strip: orders per hour as glowing embers ---------- */

const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;

/** counts: array of 24 numbers (orders per hour, midnight first) */
export function BusyHours({ counts, from = 10, to = 23 }) {
  const hours = [];
  for (let h = from; h <= to; h++) hours.push({ h, n: counts[h] ?? 0 });
  const max = Math.max(1, ...hours.map((x) => x.n));
  const peak = hours.reduce((a, b) => (b.n > a.n ? b : a), hours[0]);
  const now = new Date().getHours();

  return (
    <div className="om-card om-busy">
      <div className="om-busy-head">
        <strong>Busy hours</strong>
        <span className="om-busy-peak">
          {peak.n > 0 ? `Busiest at ${hourLabel(peak.h)} with ${peak.n} orders` : "No orders yet today"}
        </span>
      </div>
      <div className="om-busy-strip">
        {hours.map(({ h, n }) => (
          <div
            key={h}
            className={"om-ember" + (h === now ? " is-now" : "")}
            style={{ "--i": n / max }}
            title={`${hourLabel(h)}: ${n} orders`}
          >
            <span className="om-ember-label">{h % 3 === 0 ? hourLabel(h) : ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Skeleton ---------- */

export function Skeleton({ w = "100%", h = 16 }) {
  return <div className="om-skeleton" style={{ width: w, height: h }} />;
}
