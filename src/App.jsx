import { useEffect, useState } from "react";

import Footer from "./assets/components/Footer";
import Header from "./assets/components/Header";

import Home from "./pages/Home";
import Aboutus from "./pages/Aboutus";
import Menu from "./pages/Menu";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Reservation from "./pages/Reservation";
import MyReservations from "./pages/MyReservations";
import AdminDashboard from "./pages/AdminDashboard";
import CorbelPreview from "./pages/CorbelPreview";

import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
} from "react-router-dom";

import "./App.css";

const API_BASE = "http://localhost/ember-house-api";

function ProtectedAdminRoute({ children }) {
  const [authState, setAuthState] = useState("checking"); // "checking" | "allowed" | "denied"
  const location = useLocation();

  useEffect(() => {
    const controller = new AbortController();

    async function verifyAdmin() {
      try {
        const response = await fetch(`${API_BASE}/admin-auth.php`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        const data = await response.json();

        if (!controller.signal.aborted) {
          setAuthState(
            response.ok && data?.success === true && data?.admin
              ? "allowed"
              : "denied",
          );
        }
      } catch (err) {
        if (err?.name === "AbortError") return;

        if (!controller.signal.aborted) {
          setAuthState("denied");
        }
      }
    }

    verifyAdmin();

    return () => controller.abort();
  }, [location.pathname]);

  if (authState === "checking") {
    return (
      <main className="admin-gate">
        <section className="admin-gate-card">
          <div className="admin-brand-icon">E</div>
          <h1>Verifying access</h1>
          <p role="status">Checking your administrator session...</p>
        </section>
      </main>
    );
  }

  if (authState === "denied") {
    return <Navigate to="/Login" replace state={{ from: location.pathname }} />;
  }

  return children;
}

// Floating reservation button
function FloatingBookButton() {
  const location = useLocation();
  const currentPath = location.pathname.toLowerCase();

  // Hide on reservation, administrator and preview pages
  if (
    currentPath === "/reservation" ||
    currentPath === "/admindashboard" ||
    currentPath === "/corbel-preview"
  ) {
    return null;
  }

  return (
    <Link
      to="/Reservation"
      className="ember-floating-book"
      aria-label="Book a table at Ember House"
    >
      Book a Table
    </Link>
  );
}

function AppShell() {
  const location = useLocation();
  const path = location.pathname.toLowerCase();
  const isAdminRoute = path === "/admindashboard" || path === "/corbel-preview";

  return (
    <>
      {!isAdminRoute && <Header />}

      <FloatingBookButton />

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/aboutus" element={<Aboutus />} />
        <Route path="/Menu" element={<Menu />} />
        <Route path="/Login" element={<Login />} />
        <Route path="/Register" element={<Register />} />
        <Route path="/Reservation" element={<Reservation />} />
        <Route path="/MyReservations" element={<MyReservations />} />
        <Route
          path="/AdminDashboard"
          element={
            <ProtectedAdminRoute>
              <AdminDashboard />
            </ProtectedAdminRoute>
          }
        />
        <Route path="/corbel-preview" element={<CorbelPreview />} />

        {/* <Route path='/services' element={<Services/>}/> */}
      </Routes>

      {!isAdminRoute && <Footer />}
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}

export default App;
