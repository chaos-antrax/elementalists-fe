import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";

type AuthMode = "login" | "register";

export default function Home() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isLoading, session, login, register } = useAuth();
  const [mode, setMode] = useState<AuthMode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectTarget = useMemo(() => {
    const state = location.state as { from?: { pathname?: string } } | null;
    return state?.from?.pathname ?? "/lobby";
  }, [location.state]);

  if (!isLoading && session) {
    return <Navigate to={redirectTarget} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      if (mode === "login") {
        await login(username.trim(), password);
      } else {
        await register(username.trim(), password);
      }

      navigate(redirectTarget, { replace: true });
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Unable to continue",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="screen auth-screen">
      <section className="panel auth-panel">
        <div className="brand-block">
          <p className="eyebrow">Elementalists</p>
          <h1>Wizard Artillery</h1>
          <p className="muted-copy">
            Sign in to create a room, join a code, and keep the lobby behind a
            proper session boundary.
          </p>
        </div>

        <div className="mode-switch" role="tablist" aria-label="Authentication mode">
          <button
            className={`mode-option ${mode === "login" ? "active" : ""}`}
            onClick={() => setMode("login")}
            type="button"
          >
            Sign in
          </button>
          <button
            className={`mode-option ${mode === "register" ? "active" : ""}`}
            onClick={() => setMode("register")}
            type="button"
          >
            Create account
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Username</span>
            <input
              autoComplete="username"
              className="input"
              maxLength={24}
              minLength={3}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Enter your wizard name"
              required
              value={username}
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              className="input"
              minLength={6}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 6 characters"
              required
              type="password"
              value={password}
            />
          </label>

          {error ? <p className="form-error">{error}</p> : null}

          <button className="primary-button" disabled={isSubmitting} type="submit">
            {isSubmitting
              ? "Working..."
              : mode === "login"
                ? "Enter lobby"
                : "Create account"}
          </button>
        </form>
      </section>
    </div>
  );
}
