
"use client";

import BrandLogo from "@/app/components/BrandLogo";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function AdminLoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isLoading) return;

    setIsLoading(true);
    setErrorMessage("");

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to sign in.");
      }

      setPassword("");
      const destination = result.mustChangePassword
        ? "/admin/change-password"
        : result.admin?.role === "ACCOUNTANT"
          ? "/admin/finance"
          : result.admin?.role === "STAFF" ||
              result.admin?.role === "SUPERVISOR"
            ? "/staff/dashboard"
            : "/admin/dashboard";

      router.replace(destination);
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="admin-login-page">
      <div className="admin-login-container">
        <Link href="/" className="admin-login-brand">
          <BrandLogo
            alt="E-SERVICE HUB & DIGITAL CYBER logo"
            className="admin-brand-mark"
          />
          <span>
            <strong>E-SERVICE HUB</strong>
            <small>TEAM PORTAL</small>
          </span>
        </Link>

        <section className="admin-login-card">
          <div className="admin-login-icon" aria-hidden="true">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="4" y="10" width="16" height="11" rx="2" />
              <path d="M8 10V7a4 4 0 1 1 8 0v3" />
            </svg>
          </div>
          <p className="admin-login-eyebrow">
            SECURE STAFF & ADMIN PORTAL
          </p>

          <h1>Team Sign In</h1>

          <p className="admin-login-description">
            Sign in using your authorised staff or administrator credentials
            to access the E-SERVICE HUB workspace.
          </p>

          {errorMessage && (
            <div className="admin-login-error" role="alert">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <label htmlFor="admin-email">Email Address</label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Enter your team email"
              autoComplete="username"
              maxLength={254}
              required
              disabled={isLoading}
            />

            <label htmlFor="admin-password">Password</label>

            <div className="admin-password-wrapper">
              <input
                id="admin-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                maxLength={128}
                required
                disabled={isLoading}
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="admin-password-toggle"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            <button
              type="submit"
              className="admin-login-submit"
              disabled={isLoading}
            >
              {isLoading ? "Authenticating..." : "Sign In Securely"}
            </button>
          </form>

          <Link
            href="/admin/forgot-password"
            className="admin-password-reset-link"
          >
            Forgot your password?
          </Link>

          <div className="admin-login-security">
            <span aria-hidden="true">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 3 4.5 6v5.5c0 4.7 3.2 7.7 7.5 9.5 4.3-1.8 7.5-4.8 7.5-9.5V6L12 3Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            <p>
              This portal is restricted to authorised personnel.
              Never share your password or administrator session.
            </p>
          </div>
        </section>

        <Link href="/" className="admin-login-back">
          Return to public website
        </Link>

        <footer className="admin-login-footer">
          <p>QUALITY. COMMITMENT. EXCELLENCE.</p>
          <small>Copyright (c) 2026 E-SERVICE HUB & DIGITAL CYBER</small>
        </footer>
      </div>
    </main>
  );
}

