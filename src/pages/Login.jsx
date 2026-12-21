import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "../App.css";

const API_BASE = "http://localhost/ember-house-api";

function getSafeRedirectTarget(candidate, isAdmin) {
  if (
    typeof candidate === "string" &&
    candidate.startsWith("/") &&
    !candidate.startsWith("//")
  ) {
    return candidate;
  }
  return isAdmin ? "/AdminDashboard" : "/";
}

function Login() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const response = await fetch(`${API_BASE}/login.php`, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "Login failed.");
      }

      const role = String(data?.user?.role || data?.role || "").toLowerCase();
      const isAdmin =
        Boolean(data?.user?.is_admin) ||
        role === "admin" ||
        Boolean(data?.admin);
      const target = getSafeRedirectTarget(data?.redirect_to, isAdmin);

      setMessage(data?.message || "Login successful.");
      navigate(target, { replace: true });
    } catch (error) {
      setMessage(error?.message || "Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>Welcome Back</h1>
        <p>Sign in to Ember House.</p>

        <label htmlFor="email">Email address</label>
        <input
          id="email"
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
        />
        <br />

        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          placeholder="Enter password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
        />
        <br />

        <button className="ember-button" type="submit" disabled={loading}>
          {loading ? "Signing in..." : "Login"}
        </button>

        {message && <p role="status">{message}</p>}

        <p>
          New to Ember House? <Link to="/register">Create an account</Link>
        </p>
        <br />
        <Link to="/">Back to Home</Link>
      </form>
    </main>
  );
}

export default Login;
