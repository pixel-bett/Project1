

import { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import "./Reservation.css";

const API = import.meta.env.VITE_API_URL;

const SEATING = ["Dining room", "Fire counter", "Patio"];
const MEALS = ["Breakfast", "Lunch", "Dinner"];

// Placeholder image paths. Import the actual photos later.
const SEATING_OPTIONS = {
  "Dining room": {
    image: "/images/dining-room.jpg",
    description: "Enjoy a relaxed meal in our warm and elegant dining space.",
  },
  "Fire counter": {
    image: "/images/fire-counter.jpg",
    description:
      "Experience the energy of wood-fire cooking from the heart of the kitchen.",
  },
  Patio: {
    image: "/images/patio.jpg",
    description: "Enjoy your meal outdoors in a calm and welcoming setting.",
  },
};

const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const toMinutes = (label) => {
  const [clock, period] = label.split(" ");
  let [h, m] = clock.split(":").map(Number);

  if (period === "PM" && h !== 12) h += 12;
  if (period === "AM" && h === 12) h = 0;

  return h * 60 + m;
};

const groupName = (label) => {
  const mins = toMinutes(label);

  if (mins < 11 * 60) return "Breakfast";
  if (mins < 17 * 60) return "Lunch";

  return "Dinner";
};

function Reservation() {
  const [date, setDate] = useState(today());
  const [party, setParty] = useState(2);
  const [time, setTime] = useState("");
  const [meal, setMeal] = useState("Breakfast");
  const [seat, setSeat] = useState(SEATING[0]);

  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    notes: "",
  });

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [auth, setAuth] = useState("checking");

  const [availability, setAvailability] = useState({
    loading: true,
    closed: false,
    message: "",
    slots: [],
  });

  const [refresh, setRefresh] = useState(0);

  // Check login and prefill guest details.
  useEffect(() => {
    let cancelled = false;

    const checkLogin = async () => {
      try {
        const response = await fetch(`${API}/me.php`, {
          credentials: "include",
        });

        const data = await response.json();

        if (cancelled) return;

        if (data.success) {
          setForm((f) => ({
            ...f,
            name: f.name || data.user.name,
            email: f.email || data.user.email,
          }));

          setAuth("in");
        } else {
          setAuth("out");
        }
      } catch {
        if (!cancelled) setAuth("out");
      }
    };

    checkLogin();

    return () => {
      cancelled = true;
    };
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // Load available reservation times.
  useEffect(() => {
    if (auth !== "in") return;

    let cancelled = false;

    const load = async () => {
      setAvailability((a) => ({ ...a, loading: true }));

      try {
        const response = await fetch(
          `${API}/availability.php?date=${encodeURIComponent(date)}`,
        );

        const data = await response.json();

        if (cancelled) return;

        if (!response.ok || !data.success) {
          setAvailability({
            loading: false,
            closed: false,
            message: data.message || "Could not load times.",
            slots: [],
          });

          return;
        }

        setAvailability({
          loading: false,
          closed: Boolean(data.closed),
          message: data.message || "",
          slots: data.slots,
        });
      } catch {
        if (!cancelled) {
          setAvailability({
            loading: false,
            closed: false,
            message: "Unable to load times. Please try again.",
            slots: [],
          });
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [date, auth, refresh]);

  // Automatically select the first meal with available times.
  useEffect(() => {
    const first = MEALS.find((m) =>
      availability.slots.some(
        (s) => groupName(s.time) === m && s.remaining > 0,
      ),
    );

    if (first) setMeal(first);
  }, [availability.slots]);

  const slots = useMemo(
    () =>
      availability.slots.map((s) => ({
        t: s.time,
        remaining: s.remaining,
        full: s.remaining < party,
      })),
    [availability.slots, party],
  );

  const groups = useMemo(() => {
    const result = {
      Breakfast: [],
      Lunch: [],
      Dinner: [],
    };

    slots.forEach((s) => result[groupName(s.t)].push(s));

    return result;
  }, [slots]);

  const prettyDate = useMemo(() => {
    const d = new Date(date + "T12:00:00");

    return isNaN(d)
      ? ""
      : d.toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
        });
  }, [date]);

  const chosen = slots.find((s) => s.t === time);
  const timeValid = chosen && !chosen.full;

  // Submit reservation.
  const submit = async (e) => {
    e.preventDefault();
    setServerError("");

    const er = {};

    if (!date || date < today()) {
      er.date = "Pick today or a later date.";
    } else if (availability.closed) {
      er.date = "We are closed on Sundays.";
    }

    if (!time || !timeValid) {
      er.time = "Choose an available time.";
    }

    if (!form.name.trim()) {
      er.name = "Enter a name for the reservation.";
    }

    if (!/^[\d\s()+-]{7,}$/.test(form.phone)) {
      er.phone = "Enter a phone number we can reach.";
    }

    if (!/^\S+@\S+\.\S+$/.test(form.email)) {
      er.email = "Enter a valid email address.";
    }

    setErrors(er);

    if (Object.keys(er).length > 0) return;

    setSaving(true);

    try {
      const response = await fetch(`${API}/reserve.php`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: form.name,
          phone: form.phone,
          email: form.email,
          date,
          time,
          party,
          seating: seat,
          notes: form.notes,
        }),
      });

      const data = await response.json();

      if (response.status === 401) {
        setAuth("out");
        return;
      }

      if (!response.ok || !data.success) {
        setServerError(data.message || "Could not save the reservation.");

        setRefresh((n) => n + 1);
        return;
      }

      setDone(true);
      setRefresh((n) => n + 1);
    } catch {
      setServerError("Unable to reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setDone(false);
    setTime("");
    setServerError("");
    setForm({
      name: "",
      phone: "",
      email: "",
      notes: "",
    });

    setRefresh((n) => n + 1);
  };

  return (
    <div className="eh">
      <div className="eh-wrap">
        <aside className="eh-side">
          <div>
            <h1>Ember House</h1>

            <p>
              Wood-fire cooking, one hearth, no shortcuts. Reserve a table for
              breakfast, lunch or dinner.
            </p>
          </div>

          <div className="eh-info">
            <div>
              <b>Open</b>
              Monday to Saturday, 7 AM to 10 PM. Closed on Sundays.
            </div>

            <div>
              <b>Parties of 9 or more</b>
              Call us at +254 713456789 to book.
            </div>

            <div>
              <b>Holding your table</b>
              We hold it for 15 minutes past your time.
            </div>
          </div>
        </aside>

        <main className="eh-main">
          {auth === "checking" ? (
            <p>Loading...</p>
          ) : auth === "out" ? (
            <div className="eh-done" role="status">
              <h1 style={{ fontSize: "clamp(34px,5vw,52px)" }}>
                Log in to reserve
              </h1>

              <p>You need an account to book a table at Ember House.</p>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  marginTop: "20px",
                }}
              >
                <Link
                  to="/Login"
                  className="ember-button"
                  style={{
                    display: "inline-block",
                    padding: "12px 28px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    textDecoration: "none",
                  }}
                >
                  Log in
                </Link>

                <Link
                  to="/Register"
                  style={{
                    display: "inline-block",
                    padding: "10px 26px",
                    borderRadius: "8px",
                    border: "2px solid #fa0303",
                    color: "inherit",
                    fontWeight: 600,
                    textDecoration: "none",
                  }}
                >
                  Create an account
                </Link>
              </div>
            </div>
          ) : done ? (
            <div className="eh-done" role="status">
              <h1 style={{ fontSize: "clamp(34px,5vw,52px)" }}>
                Your reservation is confirmed.
              </h1>

              <p>
                Your table is booked! You can see your reservation under My
                Reservations.
              </p>

              <dl>
                <dt>Name</dt>
                <dd>{form.name}</dd>

                <dt>Date</dt>
                <dd>{prettyDate}</dd>

                <dt>Time</dt>
                <dd>{time}</dd>

                <dt>Party</dt>
                <dd>
                  {party} {party === 1 ? "guest" : "guests"}
                </dd>

                <dt>Seating</dt>
                <dd>{seat}</dd>

                {form.notes && (
                  <>
                    <dt>Notes</dt>
                    <dd>{form.notes}</dd>
                  </>
                )}
              </dl>

              <button className="eh-link" onClick={reset}>
                Make another reservation
              </button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <div className="eh-sec eh-row">
                <div>
                  <h2>
                    <label htmlFor="eh-date">Date</label>
                  </h2>

                  <input
                    id="eh-date"
                    type="date"
                    min={today()}
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setTime("");
                    }}
                  />

                  {errors.date && <div className="eh-err">{errors.date}</div>}
                </div>

                <div>
                  <h2 id="eh-party">Party size</h2>

                  <div
                    className="eh-step"
                    role="group"
                    aria-labelledby="eh-party"
                  >
                    <button
                      type="button"
                      aria-label="Fewer guests"
                      disabled={party <= 1}
                      onClick={() => {
                        setParty((p) => p - 1);
                      }}
                    >
                      −
                    </button>

                    <span aria-live="polite">
                      {party} {party === 1 ? "guest" : "guests"}
                    </span>

                    <button
                      type="button"
                      aria-label="More guests"
                      disabled={party >= 8}
                      onClick={() => {
                        setParty((p) => p + 1);
                        setTime("");
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="eh-sec">
                <h2>Time</h2>

                {availability.loading ? (
                  <div className="eh-fine">Checking available times...</div>
                ) : availability.closed ? (
                  <div className="eh-err">{availability.message}</div>
                ) : slots.length === 0 ? (
                  <div className="eh-err">
                    {availability.message || "No times available."}
                  </div>
                ) : (
                  <>
                    <div
                      className="eh-tabs"
                      role="tablist"
                      aria-label="Choose a meal"
                    >
                      {MEALS.map((m) => {
                        const openCount = groups[m].filter(
                          (s) => !s.full,
                        ).length;

                        return (
                          <button
                            type="button"
                            key={m}
                            role="tab"
                            aria-selected={meal === m}
                            className="eh-tab"
                            onClick={() => setMeal(m)}
                          >
                            <span>{m}</span>

                            <small>
                              {openCount} {openCount === 1 ? "time" : "times"}
                            </small>
                          </button>
                        );
                      })}
                    </div>

                    <div className="eh-slots" role="tabpanel">
                      {groups[meal].map((s) => (
                        <button
                          type="button"
                          key={s.t}
                          className="eh-slot"
                          disabled={s.full}
                          title={
                            s.full
                              ? "Not enough seats for your party"
                              : `${s.remaining} seats left`
                          }
                          aria-pressed={timeValid && time === s.t}
                          onClick={() => setTime(s.t)}
                        >
                          {s.t}
                        </button>
                      ))}
                    </div>

                    {groups[meal].length === 0 && (
                      <div className="eh-fine">
                        No {meal.toLowerCase()} times on this day.
                      </div>
                    )}

                    {timeValid && (
                      <div className="eh-picked">
                        Selected time: <b>{time}</b>
                      </div>
                    )}
                  </>
                )}

                {errors.time && <div className="eh-err">{errors.time}</div>}

                <div className="eh-fine">
                  Crossed-out times do not have enough seats left for your
                  party. Try another time, or contact us at +254 713456789 for
                  help with a fully booked time.
                </div>
              </div>

              {/* Seating selection with photo previews */}
              <div className="eh-sec">
                <h2>Choose your seating</h2>

                <p className="eh-seat-intro">
                  Choose the atmosphere you'd enjoy for your meal. Select an
                  option to see more.
                </p>

                <div className="eh-seat">
                  {SEATING.map((s) => {
                    const option = SEATING_OPTIONS[s];

                    return (
                      <button
                        type="button"
                        key={s}
                        className={`eh-seat-option ${
                          seat === s ? "selected" : ""
                        }`}
                        aria-pressed={seat === s}
                        onClick={() => setSeat(s)}
                      >
                        <span className="eh-seat-image">
                          <img
                            src={option.image}
                            alt={`${s} seating at Ember House`}
                            loading="lazy"
                          />
                        </span>

                        <span className="eh-seat-name">{s}</span>

                        <span className="eh-seat-description">
                          {option.description}
                        </span>

                        {seat === s && (
                          <span className="eh-seat-selected">Selected</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="eh-sec">
                <div className="eh-row" style={{ marginBottom: 16 }}>
                  <div>
                    <h2>
                      <label htmlFor="eh-name">Name</label>
                    </h2>

                    <input
                      id="eh-name"
                      autoComplete="name"
                      value={form.name}
                      onChange={set("name")}
                    />

                    {errors.name && <div className="eh-err">{errors.name}</div>}
                  </div>

                  <div>
                    <h2>
                      <label htmlFor="eh-phone">Phone</label>
                    </h2>

                    <input
                      id="eh-phone"
                      type="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={set("phone")}
                    />

                    {errors.phone && (
                      <div className="eh-err">{errors.phone}</div>
                    )}
                  </div>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <h2>
                    <label htmlFor="eh-email">Email</label>
                  </h2>

                  <input
                    id="eh-email"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={set("email")}
                  />

                  {errors.email && <div className="eh-err">{errors.email}</div>}
                </div>

                <div>
                  <h2>
                    <label htmlFor="eh-notes">
                      Allergies or special occasion (optional)
                    </label>
                  </h2>

                  <textarea
                    id="eh-notes"
                    maxLength={500}
                    value={form.notes}
                    onChange={set("notes")}
                  />
                </div>
              </div>

              {serverError && <div className="eh-err">{serverError}</div>}

              <button type="submit" className="eh-go" disabled={saving}>
                {saving ? "Saving..." : "Confirm reservation"}
              </button>

              <div className="eh-fine">
                <p>
                  Need to change it later? You can edit or cancel it under My
                  Reservations.
                </p>

                <p>If you have any questions, call us at +254 713456789.</p>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}

export default Reservation;
