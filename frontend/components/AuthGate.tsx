"use client";

import { type FormEvent, useEffect, useState } from "react";
import TunisJobsApp from "./TunisJobsApp";
import {
  authenticatedFetch,
  clearAccessToken,
  getAccessToken,
  saveAccessToken,
} from "../lib/auth";
import { getApiBaseUrl } from "../lib/api";

type AuthMode = "checking" | "open" | "login" | "authenticated" | "error";

const AUTH_REQUEST_TIMEOUT_MS = 10_000;
const AUTH_RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 10_000];

async function fetchWithTimeout(
  request: (signal: AbortSignal) => Promise<Response>,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(
    () => controller.abort(),
    AUTH_REQUEST_TIMEOUT_MS,
  );
  try {
    return await request(controller.signal);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export default function AuthGate() {
  const [mode, setMode] = useState<AuthMode>("checking");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    let retryTimer: number | null = null;
    const handleExpired = () => {
      clearAccessToken();
      setMode("login");
      setError("Your session expired. Sign in again.");
    };

    const checkServer = async (attempt = 0) => {
      try {
        const response = await fetchWithTimeout((signal) =>
          fetch(`${getApiBaseUrl()}/auth/status`, { signal }),
        );
        if (!response.ok) throw new Error("Could not check server access.");
        const status = (await response.json()) as { required: boolean };
        if (!status.required) {
          if (active) setMode("open");
          return;
        }

        const token = getAccessToken();
        if (!token) {
          if (active) setMode("login");
          return;
        }

        const session = await fetchWithTimeout((signal) =>
          authenticatedFetch(`${getApiBaseUrl()}/auth/session`, { signal }),
        );
        if (session.ok) {
          if (active) setMode("authenticated");
          return;
        }
        if (session.status === 401) {
          clearAccessToken();
          if (active) setMode("login");
          return;
        }
        throw new Error("Could not check the current session.");
      } catch {
        if (!active) return;
        const delay = AUTH_RETRY_DELAYS_MS[attempt];
        if (delay !== undefined) {
          retryTimer = window.setTimeout(() => {
            void checkServer(attempt + 1);
          }, delay);
          return;
        }
        setError("Could not reach the server. Check your connection and retry.");
        setMode("error");
      }
    };

    window.addEventListener("tunisjobs:auth-expired", handleExpired);
    void checkServer();

    return () => {
      active = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener("tunisjobs:auth-expired", handleExpired);
    };
  }, []);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`${getApiBaseUrl()}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        setError(response.status === 401 ? "Incorrect password." : "Sign-in failed.");
        return;
      }
      const result = (await response.json()) as { access_token: string };
      saveAccessToken(result.access_token);
      setPassword("");
      setMode("authenticated");
    } catch {
      setError("Could not reach the server. Check your connection and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  if (mode === "open") return <TunisJobsApp />;
  if (mode === "authenticated") {
    return (
      <TunisJobsApp
        onSignOut={() => {
          clearAccessToken();
          setMode("login");
        }}
      />
    );
  }

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="auth-title">
        <p className="eyebrow">Private dashboard</p>
        <h1 className="page-title" id="auth-title">
          {mode === "checking" ? "Connecting…" : "Sign in"}
        </h1>
        {mode === "checking" ? (
          <p className="page-sub">Connecting to the backend. It may take a moment to wake.</p>
        ) : mode === "error" ? (
          <>
            <p className="auth-error" role="alert">{error}</p>
            <button
              className="btn btn-primary"
              onClick={() => window.location.reload()}
              type="button"
            >
              Retry connection
            </button>
          </>
        ) : (
          <form className="auth-form" onSubmit={signIn}>
            <label className="field">
              <span className="field-label">Access password</span>
              <input
                autoComplete="current-password"
                autoFocus
                className="text-input"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button
              className="btn btn-primary"
              disabled={submitting}
              type="submit"
            >
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
