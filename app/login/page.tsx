"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const TEST_ACCOUNTS = [
  {
    role: "CUSTOMER",
    email: "customer@test.com",
    label: "Test Customer",
    color: "bg-blue-50 border-blue-200 text-blue-700",
  },
  {
    role: "CUSTOMER",
    email: "customer2@test.com",
    label: "Test Customer Two",
    color: "bg-blue-50 border-blue-200 text-blue-700",
  },
  {
    role: "CUSTOMER",
    email: "customer3@test.com",
    label: "Test Customer Three",
    color: "bg-blue-50 border-blue-200 text-blue-700",
  },
  {
    role: "CUSTOMER",
    email: "customer4@test.com",
    label: "Test Customer Four",
    color: "bg-blue-50 border-blue-200 text-blue-700",
  },
  {
    role: "VENUE_STAFF",
    email: "staff@venue-a.com",
    label: "Venue Staff (Venue A)",
    color: "bg-green-50 border-green-200 text-green-700",
  },
  {
    role: "VENUE_ADMIN",
    email: "admin@venue-a.com",
    label: "Venue Admin A",
    color: "bg-orange-50 border-orange-200 text-orange-700",
  },
  {
    role: "VENUE_ADMIN",
    email: "admin@venue-b.com",
    label: "Venue Admin B",
    color: "bg-orange-50 border-orange-200 text-orange-700",
  },
  {
    role: "PLATFORM_ADMIN",
    email: "platform@admin.com",
    label: "Platform Admin",
    color: "bg-purple-50 border-purple-200 text-purple-700",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent, prefillEmail?: string) => {
    e.preventDefault();
    const loginEmail = prefillEmail || email;
    const loginPassword = prefillEmail ? "password123" : password;

    if (!loginEmail || !loginPassword) {
      setError("Email and password are required.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Login failed. Please check your credentials.");
        return;
      }

      // Redirect based on role
      if (data.role === "PLATFORM_ADMIN") router.push("/admin");
      else if (data.role === "VENUE_ADMIN" || data.role === "VENUE_STAFF")
        router.push("/dashboard");
      else router.push("/");

      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-64px)] flex">
      {/* Left panel */}
      <div className="hidden lg:flex flex-1 bg-linear-to-br from-indigo-600 via-indigo-700 to-violet-800 text-white flex-col justify-between p-12">
        <div>
          <div className="flex items-center gap-3 mb-12">
            <svg className="w-10 h-10" viewBox="0 0 32 32" fill="none">
              <rect width="32" height="32" rx="8" fill="white" fillOpacity="0.2" />
              <path d="M8 22V10l8 4 8-4v12l-8-4-8 4z" fill="white" />
            </svg>
            <span className="text-2xl font-bold">Atrium</span>
          </div>
          <h1 className="text-4xl font-bold leading-tight mb-4">
            Book world-class
            <br />
            studios with ease
          </h1>
          <p className="text-indigo-200 text-lg leading-relaxed">
            The professional platform for recording studios, rehearsal spaces, and creative venues.
          </p>
        </div>
        <div className="space-y-4">
          {[
            { icon: "🎙️", text: "Recording & rehearsal studios" },
            { icon: "🔒", text: "Concurrency-safe bookings — no double-booking, ever" },
            { icon: "💳", text: "Instant payments with idempotent refunds" },
            { icon: "📊", text: "Real-time venue analytics" },
          ].map((f) => (
            <div key={f.text} className="flex items-center gap-3 text-indigo-100">
              <span className="text-xl">{f.icon}</span>
              <span>{f.text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right panel */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-slate-900">Welcome back</h2>
            <p className="text-slate-500 mt-1">Sign in to your account</p>
          </div>

          {/* Quick login cards */}
          <div className="mb-6">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3">
              Demo accounts (password:{" "}
              <code className="bg-slate-100 px-1 rounded">password123</code>)
            </p>
            <div className="grid grid-cols-1 gap-2">
              {TEST_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  onClick={(e) => {
                    setEmail(acc.email);
                    setPassword("password123");
                    handleLogin(e, acc.email);
                  }}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-lg border text-sm font-medium transition-all hover:shadow-sm ${acc.color}`}
                >
                  <span>{acc.label}</span>
                  <span className="font-mono text-xs opacity-70">{acc.email}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 mb-6">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-xs text-slate-400">or sign in manually</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clipRule="evenodd"
                />
              </svg>
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-shadow"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-shadow"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-indigo-600 text-white py-2.5 rounded-lg font-medium text-sm hover:bg-indigo-700 active:bg-indigo-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                    />
                  </svg>
                  Signing in…
                </span>
              ) : (
                "Sign In"
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
