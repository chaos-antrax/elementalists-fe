import type { FormEvent } from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/useAuth";

export default function Lobby() {
  const navigate = useNavigate();
  const { session, logout } = useAuth();
  const [joinCode, setJoinCode] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);

  if (!session) {
    return null;
  }

  const handleCreateMatch = async () => {
    setIsCreating(true);
    setCreateError(null);

    try {
      const response = await api.createMatch(session.token);
      navigate(`/lobby/${response.matchId}`);
    } catch (createMatchError) {
      setCreateError(
        createMatchError instanceof Error
          ? createMatchError.message
          : "Unable to create room",
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinMatch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsJoining(true);
    setJoinError(null);

    try {
      const response = await api.joinMatch(
        session.token,
        joinCode.trim().toUpperCase(),
      );
      navigate(`/lobby/${response.matchId}`);
    } catch (joinMatchError) {
      setJoinError(
        joinMatchError instanceof Error
          ? joinMatchError.message
          : "Unable to join room",
      );
    } finally {
      setIsJoining(false);
    }
  };

  return (
    <div className="screen page-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Welcome back</p>
          <h1>{session.player.username}</h1>
        </div>
        <div className="topbar-actions">
          <button className="ghost-button" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </header>

      <main className="grid-layout">
        <section className="panel hero-panel">
          <p className="eyebrow">Lobby management</p>
          <h2>Create a room or join one already in progress.</h2>
          <p className="muted-copy">
            This first pass keeps the UI intentionally quiet: clear actions,
            simple states, and a protected route boundary around the whole lobby.
          </p>
        </section>

        <section className="panel action-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Host</p>
              <h2>Start a fresh room</h2>
            </div>
          </div>

          <p className="muted-copy">
            A new match generates a six-character invite code and reserves the
            first slot for you.
          </p>

          {createError ? <p className="form-error">{createError}</p> : null}

          <button
            className="primary-button"
            disabled={isCreating}
            onClick={() => void handleCreateMatch()}
            type="button"
          >
            {isCreating ? "Creating..." : "Create room"}
          </button>
        </section>

        <section className="panel action-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Guest</p>
              <h2>Join with a code</h2>
            </div>
          </div>

          <form className="stack-form" onSubmit={handleJoinMatch}>
            <label className="field">
              <span>Room code</span>
              <input
                className="input input-code"
                maxLength={6}
                onChange={(event) =>
                  setJoinCode(event.target.value.replace(/\s/g, "").toUpperCase())
                }
                placeholder="ABC123"
                required
                value={joinCode}
              />
            </label>

            {joinError ? <p className="form-error">{joinError}</p> : null}

            <button className="secondary-button" disabled={isJoining} type="submit">
              {isJoining ? "Joining..." : "Join room"}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
