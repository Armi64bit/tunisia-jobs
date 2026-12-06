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

export default function AuthGate() {
  const [mode, setMode] = useState<AuthMode>("checking");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const handleExpired = () => {
      clearAccessToken();
      setMode("login");
      setError("Your session expired. Sign in again.");
    };

    window.addEventListener("tunisjobs:auth-expired", handleExpired);
    fetch(`${getApiBaseUrl()}/auth/status`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not check server access.");
        const status = (await response.json()) as { required: boolean };
        if (!status.required) return "open" as const;

        const token = getAccessToken();
        if (!token) return "login" as const;

        const session = await authenticatedFetch(
          `${getApiBaseUrl()}/auth/session`,
        );
        if (session.ok) return "authenticated" as const;
        clearAccessToken();
        return "login" as const;
      })
      .then((nextMode) => {
        if (active) setMode(nextMode);
      })
      .catch(() => {
        if (active) {
          setError("Could not reach the server. Check your connection and retry.");
          setMode("error");
        }
      });

    return () => {
      active = false;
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
          <p className="page-sub">Checking the server access settings.</p>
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
