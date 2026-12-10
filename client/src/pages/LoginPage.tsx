import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(mode: string, name: string, email: string, password: string) {
  const errors: Record<string, string> = {};
  if (mode === "register" && name.trim().length < 2) {
    errors.name = "Enter your full name";
  }
  if (EMAIL_PATTERN.test(email.trim()) === false) {
    errors.email = "Enter a valid email, like name@example.com";
  }
  if (mode === "login" && password === "") {
    errors.password = "Enter your password";
  }
  if (mode === "register") {
    if (password.length < 8) {
      errors.password = "Use at least 8 characters";
    } else if (/[A-Za-z]/.test(password) === false || /[0-9]/.test(password) === false) {
      errors.password = "Use letters and numbers";
    }
  }
  return errors;
}

export default function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Where to go after login (e.g. /login?next=/orders)
  let next = searchParams.get("next");
  if (next === null || next.startsWith("/") === false) {
    next = "/";
  }

  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);

  // Already logged in → go on
  useEffect(function () {
    if (auth.checking === false && auth.user !== null) {
      navigate(String(next), { replace: true });
    }
  }, [auth.checking, auth.user]);

  function switchMode(newMode: string) {
    setMode(newMode);
    setErrors({});
    setMessage("");
  }

  async function handleSubmit(event: any) {
    event.preventDefault();                           // stop the page from reloading
    setMessage("");
    const found = validate(mode, name, email, password);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }

    setWorking(true);
    try {
      if (mode === "login") {
        await auth.login(email, password);
      } else {
        await auth.register(name, email, password);
      }
      navigate(String(next), { replace: true });
    } catch (err: any) {
      if (err.status === 409) {
        setErrors({ email: "An account with this email already exists. Log in instead." });
      } else if (err.status === 401) {
        setMessage("Incorrect email or password.");
      } else if (err.status === 400 && err.data !== null && err.data !== undefined) {
        setMessage(err.message);
      } else if (err.status >= 500) {
        setMessage("We couldn't sign you in right now. Please try again.");
      } else {
        setMessage(err.message);                      // e.g. 429 "Too many attempts…"
      }
    } finally {
      setWorking(false);
    }
  }

  function inputClass(field: string) {
    if (errors[field] !== undefined) {
      return "input invalid";
    }
    return "input";
  }

  let buttonLabel = "Log in";
  if (mode === "register") {
    buttonLabel = "Create account";
  }
  if (working) {
    buttonLabel = "Please wait…";
  }

  let passwordType = "password";
  let toggleLabel = "Show";
  if (showPassword) {
    passwordType = "text";
    toggleLabel = "Hide";
  }

  return (
    <div className="auth-page">
      <div className="panel auth-card">
        <div className="auth-tabs">
          <button className={mode === "login" ? "auth-tab active" : "auth-tab"}
            onClick={function () { switchMode("login"); }}>Log in</button>
          <button className={mode === "register" ? "auth-tab active" : "auth-tab"}
            onClick={function () { switchMode("register"); }}>Create account</button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          {mode === "register" && (
            <label className="field">
              <span className="field-label">Full name</span>
              <input className={inputClass("name")} value={name} autoComplete="name"
                onChange={function (e) { setName(e.target.value); }} />
              {errors.name !== undefined && <span className="field-error">{errors.name}</span>}
            </label>
          )}

          <label className="field">
            <span className="field-label">Email</span>
            <input className={inputClass("email")} type="email" value={email} autoComplete="email"
              onChange={function (e) { setEmail(e.target.value); }} />
            {errors.email !== undefined && <span className="field-error">{errors.email}</span>}
          </label>

          <label className="field">
            <span className="field-label">Password</span>
            <div className="password-row">
              <input className={inputClass("password")} type={passwordType} value={password}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                onChange={function (e) { setPassword(e.target.value); }} />
              <button type="button" className="link-button"
                onClick={function () { setShowPassword(!showPassword); }}>{toggleLabel}</button>
            </div>
            {errors.password !== undefined && <span className="field-error">{errors.password}</span>}
            {mode === "register" && errors.password === undefined && (
              <span className="field-hint muted">At least 8 characters, with letters and numbers</span>
            )}
          </label>

          {message !== "" && <p className="error">{message}</p>}

          <button type="submit" className="button primary wide" disabled={working}>{buttonLabel}</button>
        </form>

        <p className="muted small-text auth-footer">
          Ordered as a guest? <Link to="/track" className="link-button">Track your order</Link>
        </p>
      </div>
    </div>
  );
}