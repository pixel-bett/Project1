import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import "./Header.css";

const API = import.meta.env.VITE_API_URL;

function Header({ theme, onToggleTheme }) {
  const [user, setUser] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    let cancelled = false;

    const checkUser = async () => {
      try {
        const response = await fetch(`${API}/me.php`, {
          credentials: "include",
        });

        const data = await response.json();

        if (!cancelled) {
          setUser(data.success ? data.user : null);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
        }
      }
    };

    checkUser();

    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  // Escape closes the side panel and prevents background scrolling.
  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    try {
      await fetch(`${API}/logout.php`, {
        method: "POST",
        credentials: "include",
      });
    } catch {
      // The next page check will verify the login state.
    }

    setUser(null);
    setMenuOpen(false);
    navigate("/");
  };

  return (
    <>
      <header className="site-header">
        <button
          type="button"
          className="site-menu-toggle"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="site-drawer"
          onClick={() => setMenuOpen(true)}
        >
          <span />
          <span />
          <span />
        </button>

        <button
          type="button"
          className="site-theme-toggle"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        >
          <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
          <span className="site-theme-label">
            {theme === "dark" ? "Light" : "Dark"}
          </span>
        </button>

        <Link
          to="/"
          className="site-header-brand"
          aria-label="Ember House home"
        >
          <img className="site-header-logo" src="/logo.png" alt="Ember House" />
        </Link>

        <nav className="site-nav" aria-label="Main navigation">
          <NavLink to="/" end>
            Home
          </NavLink>

          <NavLink to="/aboutus">About Us</NavLink>

          <NavLink to="/Menu">Menu</NavLink>

          <NavLink to="/Reservation">Reservation</NavLink>

          {user && <NavLink to="/MyReservations">My Reservations</NavLink>}
        </nav>

        <div className="site-auth">
          {user ? (
            <>
              <span className="site-greeting">
                Hi, <strong>{user.name}</strong>
              </span>

              <button
                type="button"
                className="site-btn site-btn-outline"
                onClick={handleLogout}
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/Login" className="site-auth-link">
                Login
              </Link>

              <Link to="/Register" className="site-btn site-btn-solid">
                Register
              </Link>
            </>
          )}
        </div>
      </header>

      <div
        className={`site-overlay ${menuOpen ? "open" : ""}`}
        onClick={closeMenu}
        aria-hidden="true"
      />

      <aside
        id="site-drawer"
        className={`site-drawer ${menuOpen ? "open" : ""}`}
        aria-label="Side navigation"
      >
        <div className="site-drawer-top">
          <span className="site-drawer-title">EMBER HOUSE</span>

          <button
            type="button"
            className="site-drawer-close"
            aria-label="Close menu"
            onClick={closeMenu}
          >
            ×
          </button>
        </div>

        <nav className="site-drawer-nav" aria-label="Side navigation links">
          <NavLink to="/" end onClick={closeMenu}>
            Home
          </NavLink>

          <NavLink to="/aboutus" onClick={closeMenu}>
            About Us
          </NavLink>

          <NavLink to="/Menu" onClick={closeMenu}>
            Menu
          </NavLink>

          <NavLink to="/Reservation" onClick={closeMenu}>
            Reservation
          </NavLink>

          {user && (
            <NavLink to="/MyReservations" onClick={closeMenu}>
              My Reservations
            </NavLink>
          )}
        </nav>

        <div className="site-drawer-auth">
          <button
            type="button"
            className="site-btn site-btn-outline site-drawer-theme"
            onClick={onToggleTheme}
          >
            {theme === "dark"
              ? "☀ Switch to Light Mode"
              : "☾ Switch to Dark Mode"}
          </button>

          {user ? (
            <>
              <p className="site-drawer-greeting">
                Signed in as <strong>{user.name}</strong>
              </p>

              <button
                type="button"
                className="site-btn site-btn-outline"
                onClick={handleLogout}
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                to="/Login"
                className="site-btn site-btn-outline"
                onClick={closeMenu}
              >
                Login
              </Link>

              <Link
                to="/Register"
                className="site-btn site-btn-solid"
                onClick={closeMenu}
              >
                Register
              </Link>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

export default Header;
