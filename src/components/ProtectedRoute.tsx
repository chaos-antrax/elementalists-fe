import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/useAuth";

export default function ProtectedRoute() {
  const { isLoading, session } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="screen shell-center">
        <div className="panel status-panel">
          <p className="eyebrow">Session</p>
          <h1>Checking your account</h1>
          <p className="muted-copy">
            We&apos;re restoring your session so the lobby stays behind a proper
            guard.
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
