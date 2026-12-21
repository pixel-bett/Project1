import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import "../App.css";
import "./MyReservations.css";

const API = import.meta.env.VITE_API_URL;
const SEATING = ["Dining room", "Fire counter", "Patio"];
const MEALS = ["Breakfast", "Lunch", "Dinner"];

const todayString = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const prettyDate = (value) => {
  const d = new Date(value + "T12:00:00");
  return isNaN(d)
    ? value
    : d.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      });
};

// Turns "7:30 AM" into minutes after midnight, so times can be grouped.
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

const buttonBase = {
  border: "none",
  borderRadius: "8px",
  padding: "10px 18px",
  fontWeight: 600,
  fontSize: "14px",
  cursor: "pointer",
  transition: "background 0.2s ease, opacity 0.2s ease",
};

const editButtonStyle = {
  ...buttonBase,
  background: "#c66b3d",
  color: "#ffffff",
};

const cancelButtonStyle = {
  ...buttonBase,
  background: "#292524",
  color: "#ffffff",
  border: "1px solid #a79595",
};

const clearButtonStyle = {
  ...buttonBase,
  background: "#292524",
  color: "#ffffff",
  border: "1px solid #a79595",
};

const showButtonStyle = {
  ...buttonBase,
  background: "#eee1d1",
  color: "#38251d",
  border: "1px solid #c66b3d",
};

function MyReservations() {
  const [reservations, setReservations] = useState([]);
  const [status, setStatus] = useState("loading");
  const [cancellingId, setCancellingId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showCancelled, setShowCancelled] = useState(false);
  const [meal, setMeal] = useState("Breakfast");

  const [availability, setAvailability] = useState({
    loading: false,
    closed: false,
    message: "",
    slots: [],
  });

  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    date: "",
    time: "",
    party: 2,
    seating: SEATING[0],
    notes: "",
  });

  const editingReservation = reservations.find(
    (r) => String(r.id) === String(editingId),
  );

  const cancelledCount = useMemo(
    () =>
      reservations.filter((r) => r.status === "cancelled").length,
    [reservations],
  );

  const visibleReservations = useMemo(
    () =>
      showCancelled
        ? reservations
        : reservations.filter((r) => r.status !== "cancelled"),
    [reservations, showCancelled],
  );

  // Load the customer's reservations.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const response = await fetch(`${API}/my-reservations.php`, {
          credentials: "include",
        });

        if (response.status === 401) {
          if (!cancelled) setStatus("loggedOut");
          return;
        }

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Could not load reservations.",
          );
        }

        if (!cancelled) {
          setReservations(data.reservations);
          setStatus("ready");
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load available times when editing a reservation.
  useEffect(() => {
    if (!editingReservation || !form.date) return;

    let cancelled = false;

    const loadAvailability = async () => {
      setAvailability({
        loading: true,
        closed: false,
        message: "",
        slots: [],
      });

      try {
        const response = await fetch(
          `${API}/availability.php?date=${encodeURIComponent(form.date)}`,
        );

        const data = await response.json();

        if (cancelled) return;

        if (!response.ok || !data.success) {
          setAvailability({
            loading: false,
            closed: false,
            message:
              data.message || "Could not load available times.",
            slots: [],
          });
          return;
        }

        setAvailability({
          loading: false,
          closed: Boolean(data.closed),
          message: data.message || "",
          slots: data.slots || [],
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

    loadAvailability();

    return () => {
      cancelled = true;
    };
  }, [editingId, editingReservation, form.date]);

  // Calculate available seats, adding back this reservation's
  // existing guests when checking its original time.
  const availableSlots = useMemo(() => {
    return availability.slots.map((slot) => {
      let remaining = Number(slot.remaining);

      if (
        editingReservation &&
        form.date === editingReservation.reservation_date &&
        slot.time === editingReservation.reservation_time &&
        ["pending", "confirmed"].includes(editingReservation.status)
      ) {
        remaining += Number(editingReservation.party_size);
      }

      return {
        time: slot.time,
        remaining,
        full: remaining < Number(form.party),
      };
    });
  }, [availability.slots, editingReservation, form.date, form.party]);

  // Group the times into Breakfast, Lunch and Dinner.
  const groups = useMemo(() => {
    const result = { Breakfast: [], Lunch: [], Dinner: [] };
    availableSlots.forEach((s) => result[groupName(s.time)].push(s));
    return result;
  }, [availableSlots]);

  // When new times load, show the tab of the chosen time,
  // or else the first tab that still has free times.
  useEffect(() => {
    if (!editingReservation || availability.slots.length === 0) return;

    const keep =
      form.time && availability.slots.some((s) => s.time === form.time)
        ? groupName(form.time)
        : null;

    const first = MEALS.find((m) =>
      availableSlots.some((s) => groupName(s.time) === m && !s.full),
    );

    setMeal(keep || first || "Breakfast");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availability.slots]);

  const changeField = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  // Open the editor.
  const startEditing = (r) => {
    setNotice("");
    setError("");
    setEditingId(r.id);
    setMeal(groupName(r.reservation_time));

    setForm({
      name: r.name || "",
      phone: r.phone || "",
      email: r.email || "",
      date: r.reservation_date,
      time: r.reservation_time,
      party: Number(r.party_size),
      seating: r.seating,
      notes: r.notes || "",
    });
  };

  // Close the editor.
  const stopEditing = () => {
    setEditingId(null);
    setError("");

    setAvailability({
      loading: false,
      closed: false,
      message: "",
      slots: [],
    });
  };

  // Save edited reservation.
  const saveChanges = async (e) => {
    e.preventDefault();

    setError("");
    setNotice("");

    if (!editingReservation) return;

    if (!form.date || form.date < todayString()) {
      setError("Choose today or a future date.");
      return;
    }

    if (availability.closed) {
      setError("The restaurant is closed on Sundays.");
      return;
    }

    const chosen = availableSlots.find(
      (s) => s.time === form.time,
    );

    if (availability.loading || !chosen || chosen.full) {
      setError("Choose a time with enough seats available.");
      return;
    }

    if (!form.name.trim()) {
      setError("Enter a name for the reservation.");
      return;
    }

    if (!/^[\d\s()+-]{7,30}$/.test(form.phone)) {
      setError("Enter a valid phone number.");
      return;
    }

    if (!/^\S+@\S+\.\S+$/.test(form.email)) {
      setError("Enter a valid email address.");
      return;
    }

    if (Number(form.party) < 1 || Number(form.party) > 8) {
      setError("Party size must be between 1 and 8 guests.");
      return;
    }

    if (!SEATING.includes(form.seating)) {
      setError("Choose a valid seating area.");
      return;
    }

    if (form.notes.length > 500) {
      setError("Notes must be 500 characters or fewer.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${API}/edit-reservation.php`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id: editingReservation.id,
            name: form.name.trim(),
            phone: form.phone.trim(),
            email: form.email.trim(),
            date: form.date,
            time: form.time,
            party: Number(form.party),
            seating: form.seating,
            notes: form.notes.trim(),
          }),
        },
      );

      const data = await response.json();

      if (response.status === 401) {
        setError(
          "Your session has expired. Please log in again.",
        );
        return;
      }

      if (!response.ok || !data.success) {
        setError(
          data.message || "Could not update the reservation.",
        );
        return;
      }

      const refreshed = await fetch(
        `${API}/my-reservations.php`,
        {
          credentials: "include",
        },
      );

      const refreshedData = await refreshed.json();

      if (!refreshed.ok || !refreshedData.success) {
        setError(
          "Your reservation was updated, but the list could not refresh. Please reload this page.",
        );
        setEditingId(null);
        return;
      }

      setReservations(refreshedData.reservations);
      setEditingId(null);
      setNotice("Reservation updated successfully.");
    } catch {
      setError("Unable to reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  // Cancel a reservation.
  const cancelReservation = async (id) => {
    if (!window.confirm("Cancel this reservation?")) return;

    setNotice("");
    setError("");
    setCancellingId(id);

    try {
      const response = await fetch(
        `${API}/cancel-reservation.php`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ id }),
        },
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        setError(
          data.message || "Could not cancel the reservation.",
        );
        return;
      }

      setReservations((list) =>
        list.map((r) =>
          String(r.id) === String(id)
            ? { ...r, status: "cancelled" }
            : r,
        ),
      );

      if (String(editingId) === String(id)) {
        stopEditing();
      }

      setNotice("Reservation cancelled.");
    } catch {
      setError("Unable to reach the server. Please try again.");
    } finally {
      setCancellingId(null);
    }
  };

  // Hide cancelled reservations without deleting database records.
  const clearCancelled = () => {
    setShowCancelled(false);
    setNotice("Cancelled reservations are hidden. You can show them again anytime.");
  };

  return (
    <main className="login-page">
      <section className="login-card">
        <h1>My Reservations</h1>

        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}

        {status === "loading" && (
          <p>Loading your reservations...</p>
        )}

        {status === "loggedOut" && (
          <p>
            Please <Link to="/Login">log in</Link> to see your
            reservations.
          </p>
        )}

        {status === "error" && (
          <p role="alert">
            Could not load your reservations. Please try again.
          </p>
        )}

        {status === "ready" && cancelledCount > 0 && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              margin: "16px 0",
            }}
          >
            {showCancelled ? (
              <button
                type="button"
                onClick={clearCancelled}
                style={clearButtonStyle}
              >
                Clear Cancelled
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowCancelled(true);
                  setNotice("Showing your cancelled reservations.");
                }}
                style={showButtonStyle}
              >
                Show Cancelled ({cancelledCount})
              </button>
            )}
          </div>
        )}

        {status === "ready" && reservations.length === 0 && (
          <p>
            You have no reservations yet.{" "}
            <Link to="/Reservation">Book a table</Link>
          </p>
        )}

        {status === "ready" &&
          reservations.length > 0 &&
          visibleReservations.length === 0 && (
            <p>
              You have no active reservations. Your cancelled
              reservations are hidden.
            </p>
          )}

        {status === "ready" &&
          visibleReservations.map((r) => {
            const canManage =
              ["pending", "confirmed"].includes(r.status) &&
              r.reservation_date >= todayString();

            return (
              <article
                key={r.id}
                style={{
                  margin: "16px 0",
                  padding: "18px",
                  border: "1px solid #968b8b",
                  borderRadius: "12px",
                  background: "#292524",
                  color: "#ffffff",
                }}
              >
                <h3>
                  {prettyDate(r.reservation_date)} at{" "}
                  {r.reservation_time}
                </h3>

                <p>
                  {r.party_size}{" "}
                  {Number(r.party_size) === 1
                    ? "guest"
                    : "guests"}
                  {" · "}
                  {r.seating}
                </p>

                <p>
                  Status:{" "}
                  <strong>
                    {String(r.status || "unknown")
                      .charAt(0)
                      .toUpperCase() +
                      String(r.status || "unknown").slice(1)}
                  </strong>
                </p>

                {r.notes && <p>Notes: {r.notes}</p>}

                {canManage && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "10px",
                      marginTop: "14px",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        String(editingId) === String(r.id)
                          ? stopEditing()
                          : startEditing(r)
                      }
                      disabled={
                        saving || cancellingId === r.id
                      }
                      style={{
                        ...editButtonStyle,
                        opacity:
                          saving || cancellingId === r.id
                            ? 0.6
                            : 1,
                      }}
                    >
                      {String(editingId) === String(r.id)
                        ? "Close editor"
                        : "Edit reservation"}
                    </button>

                    <button
                      type="button"
                      disabled={
                        cancellingId === r.id || saving
                      }
                      onClick={() => cancelReservation(r.id)}
                      style={{
                        ...cancelButtonStyle,
                        cursor:
                          cancellingId === r.id || saving
                            ? "wait"
                            : "pointer",
                        opacity:
                          cancellingId === r.id || saving
                            ? 0.6
                            : 1,
                      }}
                    >
                      {cancellingId === r.id
                        ? "Cancelling..."
                        : "Cancel reservation"}
                    </button>
                  </div>
                )}

                {String(editingId) === String(r.id) && (
                  <form onSubmit={saveChanges} className="mr-edit">
                    <h3>Edit your reservation</h3>

                    <div className="mr-row">
                      <div>
                        <label className="mr-label" htmlFor="mr-date">
                          Date
                        </label>
                        <input
                          id="mr-date"
                          className="mr-input"
                          type="date"
                          min={todayString()}
                          value={form.date}
                          onChange={(e) => {
                            changeField("date", e.target.value);
                            changeField("time", "");
                          }}
                          required
                        />
                      </div>

                      <div>
                        <span className="mr-label">Party size</span>
                        <div className="mr-step" role="group">
                          <button
                            type="button"
                            aria-label="Fewer guests"
                            disabled={Number(form.party) <= 1}
                            onClick={() => {
                              changeField(
                                "party",
                                Number(form.party) - 1,
                              );
                              changeField("time", "");
                            }}
                          >
                            −
                          </button>

                          <span aria-live="polite">
                            {form.party}{" "}
                            {Number(form.party) === 1
                              ? "guest"
                              : "guests"}
                          </span>

                          <button
                            type="button"
                            aria-label="More guests"
                            disabled={Number(form.party) >= 8}
                            onClick={() => {
                              changeField(
                                "party",
                                Number(form.party) + 1,
                              );
                              changeField("time", "");
                            }}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <span className="mr-label">Time</span>

                      {availability.loading ? (
                        <p className="mr-note">
                          Checking available times...
                        </p>
                      ) : availability.closed ? (
                        <p className="mr-note">
                          {availability.message}
                        </p>
                      ) : availableSlots.length === 0 ? (
                        <p className="mr-note">
                          {availability.message ||
                            "No times available."}
                        </p>
                      ) : (
                        <>
                          <div
                            className="mr-tabs"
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
                                  className="mr-tab"
                                  onClick={() => setMeal(m)}
                                >
                                  <span>{m}</span>
                                  <small>
                                    {openCount}{" "}
                                    {openCount === 1
                                      ? "time"
                                      : "times"}
                                  </small>
                                </button>
                              );
                            })}
                          </div>

                          <div className="mr-slots" role="tabpanel">
                            {groups[meal].map((slot) => (
                              <button
                                key={slot.time}
                                type="button"
                                className="mr-slot"
                                disabled={slot.full}
                                aria-pressed={
                                  form.time === slot.time
                                }
                                onClick={() =>
                                  changeField("time", slot.time)
                                }
                              >
                                {slot.time}
                              </button>
                            ))}
                          </div>

                          {groups[meal].length === 0 && (
                            <p className="mr-note">
                              No {meal.toLowerCase()} times on this
                              day.
                            </p>
                          )}

                          {form.time && (
                            <div className="mr-picked">
                              Selected time: <b>{form.time}</b>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    <div>
                      <span className="mr-label">Seating</span>
                      <div className="mr-seat">
                        {SEATING.map((seat) => (
                          <button
                            type="button"
                            key={seat}
                            aria-pressed={form.seating === seat}
                            onClick={() =>
                              changeField("seating", seat)
                            }
                          >
                            {seat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mr-row">
                      <div>
                        <label className="mr-label" htmlFor="mr-name">
                          Name
                        </label>
                        <input
                          id="mr-name"
                          className="mr-input"
                          value={form.name}
                          maxLength={100}
                          onChange={(e) =>
                            changeField("name", e.target.value)
                          }
                          required
                        />
                      </div>

                      <div>
                        <label className="mr-label" htmlFor="mr-phone">
                          Phone
                        </label>
                        <input
                          id="mr-phone"
                          className="mr-input"
                          type="tel"
                          value={form.phone}
                          onChange={(e) =>
                            changeField("phone", e.target.value)
                          }
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mr-label" htmlFor="mr-email">
                        Email
                      </label>
                      <input
                        id="mr-email"
                        className="mr-input"
                        type="email"
                        value={form.email}
                        onChange={(e) =>
                          changeField("email", e.target.value)
                        }
                        required
                      />
                    </div>

                    <div>
                      <label className="mr-label" htmlFor="mr-notes">
                        Notes (optional)
                      </label>
                      <textarea
                        id="mr-notes"
                        className="mr-input"
                        value={form.notes}
                        maxLength={500}
                        rows={3}
                        onChange={(e) =>
                          changeField("notes", e.target.value)
                        }
                      />
                    </div>

                    <div className="mr-actions">
                      <button
                        type="submit"
                        className="mr-save"
                        disabled={saving}
                      >
                        {saving
                          ? "Saving changes..."
                          : "Save changes"}
                      </button>

                      <button
                        type="button"
                        className="mr-cancel"
                        disabled={saving}
                        onClick={stopEditing}
                      >
                        Cancel editing
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}

        <br />
        <Link to="/">Back to Home</Link>
      </section>
    </main>
  );
}

export default MyReservations;