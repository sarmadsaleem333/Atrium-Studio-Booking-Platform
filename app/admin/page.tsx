"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

type Stat = {
  totalRevenue: number;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
};

export default function AdminPage() {
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState("");
  const [venues, setVenues] = useState<any[]>([]);

  useEffect(() => {
    fetch("/api/admin/venues")
      .then((r) => r.json())
      .then((d) => setVenues(d.venues || []))
      .catch(() => {});
  }, []);

  const runReconciliation = async () => {
    setLoading(true);
    setError("");
    setReport(null);
    try {
      const res = await fetch("/api/admin/reconciliation");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unauthorized");
      setReport(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Platform Admin</h1>
        <p className="text-slate-500 mt-1">Cross-venue overview and financial reconciliation</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Venues table */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800">All Venues</h2>
          </div>
          {venues.length === 0 ? (
            <div className="px-6 py-10 text-center text-slate-400 text-sm">Loading venues…</div>
          ) : (
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Venue</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">City</th>
                  <th className="text-right px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rooms</th>
                  <th className="text-right px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Bookings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {venues.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-3 font-medium text-slate-800 text-sm">{v.name}</td>
                    <td className="px-6 py-3 text-slate-500 text-sm">{v.city}</td>
                    <td className="px-6 py-3 text-right text-slate-700 text-sm">{v._count?.rooms ?? 0}</td>
                    <td className="px-6 py-3 text-right text-slate-700 text-sm">{v._count?.bookings ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Reconciliation panel */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-semibold text-slate-800 mb-2">Financial Reconciliation</h2>
          <p className="text-xs text-slate-500 mb-5">
            Verify every successful charge maps to a confirmed booking or a matching refund. Should return zero discrepancies on clean data.
          </p>
          <button
            onClick={runReconciliation}
            disabled={loading}
            className="w-full bg-purple-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-purple-700 transition-colors disabled:opacity-60"
          >
            {loading ? "Running…" : "Run Report"}
          </button>

          {error && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">{error}</div>
          )}

          {report && (
            <div className="mt-5">
              <div className="grid grid-cols-3 gap-2 mb-4">
                <div className="text-center p-3 bg-slate-50 rounded-xl">
                  <p className="text-lg font-bold text-slate-900">{report.summary.totalChargesChecked}</p>
                  <p className="text-xs text-slate-500">Checked</p>
                </div>
                <div className="text-center p-3 bg-green-50 rounded-xl">
                  <p className="text-lg font-bold text-green-700">{report.summary.healthyCharges}</p>
                  <p className="text-xs text-green-600">Healthy</p>
                </div>
                <div className={`text-center p-3 rounded-xl ${report.summary.discrepanciesFound > 0 ? "bg-red-50" : "bg-green-50"}`}>
                  <p className={`text-lg font-bold ${report.summary.discrepanciesFound > 0 ? "text-red-700" : "text-green-700"}`}>
                    {report.summary.discrepanciesFound}
                  </p>
                  <p className={`text-xs ${report.summary.discrepanciesFound > 0 ? "text-red-600" : "text-green-600"}`}>Issues</p>
                </div>
              </div>

              {report.discrepancies.length === 0 ? (
                <div className="flex items-center gap-2 text-green-700 text-sm p-3 bg-green-50 rounded-lg">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  All clear — no discrepancies found!
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {report.discrepancies.map((d: any, i: number) => (
                    <div key={i} className="p-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                      <p className="font-semibold">{d.issue}</p>
                      <p className="opacity-70 mt-0.5 font-mono truncate">{d.bookingId}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
