import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "../App.css";

const API = import.meta.env.VITE_API_URL;

function Register() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage("");

    if (password !== confirm) {
      setMessage("The two passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API}/register.php`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Registration failed.");
      }

      setMessage("Account created. Taking you to the login page...");
      setTimeout(() => navigate("/Login"), 1200);
    } catch (error) {
      setMessage(error.message || "Unable to reach the server.");
    } finally {
      setLoading(false);
    }
  };
  

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>Create an Account</h1>
        <p>Join Ember House.</p>

        <label htmlFor="name">Full name</label>
        <input
          id="name"
          type="text"
          placeholder="Enter your name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="name"
          required
        />
        <br />

        <label htmlFor="email">Email</label>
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
          placeholder="Choose a password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          required
        />
        <br />

        <label htmlFor="confirm">Confirm password</label>
        <input
          id="confirm"
          type="password"
          placeholder="Type the password again"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="new-password"
          required
        />
        <br />

        <button className="ember-button" type="submit" disabled={loading}>
          {loading ? "Creating account..." : "Create account"}
        </button>

        {message && <p role="status">{message}</p>}

        <p>
          Already have an account? <Link to="/Login">Login</Link>
        </p>
        <br />
        <Link to="/">Back to Home</Link>
      </form>
    </main>
  );
}

export default Register;
