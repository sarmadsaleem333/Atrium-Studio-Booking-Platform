"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useState, useEffect } from "react";

export function NavBar() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<{ name: string; role: string; email: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => { if (d.user) setUser(d.user); })
      .catch(() => {});
  }, [pathname]);

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
    router.refresh();
  };

  const roleColor: Record<string, string> = {
    CUSTOMER: "bg-blue-100 text-blue-700",
    VENUE_STAFF: "bg-green-100 text-green-700",
    VENUE_ADMIN: "bg-orange-100 text-orange-700",
    PLATFORM_ADMIN: "bg-purple-100 text-purple-700",
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-sm">
      <div className="max-w-7xl mx-auto px-6 flex items-center justify-between h-16">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 font-bold text-xl text-indigo-600">
          <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="8" fill="#6366f1" />
            <path d="M8 22V10l8 4 8-4v12l-8-4-8 4z" fill="white" fillOpacity="0.9" />
          </svg>
          <span>Atrium</span>
        </Link>

        {/* Nav Links */}
        <nav className="hidden md:flex items-center gap-1">
          <Link href="/" className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${pathname === "/" ? "bg-indigo-50 text-indigo-600" : "text-slate-600 hover:bg-slate-100"}`}>
            Search Studios
          </Link>
          {user && (user.role === "CUSTOMER") && (
            <Link href="/my-bookings" className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${pathname === "/my-bookings" ? "bg-indigo-50 text-indigo-600" : "text-slate-600 hover:bg-slate-100"}`}>
              My Bookings
            </Link>
          )}
          {user && (user.role === "VENUE_ADMIN" || user.role === "VENUE_STAFF") && (
            <>
              <Link href="/dashboard" className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${pathname.startsWith("/dashboard") ? "bg-indigo-50 text-indigo-600" : "text-slate-600 hover:bg-slate-100"}`}>
                Dashboard
              </Link>
            </>
          )}
          {user && user.role === "PLATFORM_ADMIN" && (
            <Link href="/admin" className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${pathname.startsWith("/admin") ? "bg-indigo-50 text-indigo-600" : "text-slate-600 hover:bg-slate-100"}`}>
              Platform Admin
            </Link>
          )}
        </nav>

        {/* User area */}
        <div className="flex items-center gap-3">
          {user ? (
            <div className="relative">
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">
                  {user.name[0].toUpperCase()}
                </div>
                <div className="hidden sm:block text-left">
                  <div className="text-sm font-medium text-slate-800">{user.name}</div>
                  <div className={`text-xs px-1.5 py-0.5 rounded-full inline-block font-medium ${roleColor[user.role] || "bg-gray-100 text-gray-700"}`}>{user.role.replace("_", " ")}</div>
                </div>
                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-50">
                  <div className="px-4 py-2 border-b border-slate-100">
                    <p className="text-xs text-slate-500">Signed in as</p>
                    <p className="text-sm font-medium text-slate-800 truncate">{user.email}</p>
                  </div>
                  <button onClick={logout} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors">
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link href="/login" className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors">
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
