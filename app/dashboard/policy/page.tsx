"use client";

import { useState } from "react";
import Link from "next/link";

const DEFAULT_TIERS = [
  { thresholdHours: 48, roomRefundPercent: 100, equipmentRefundPercent: 100 },
  { thresholdHours: 24, roomRefundPercent: 50, equipmentRefundPercent: 50 },
  { thresholdHours: 0, roomRefundPercent: 0, equipmentRefundPercent: 0 },
];

export default function PolicyEditorPage() {
  const [tiers, setTiers] = useState(DEFAULT_TIERS);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const updateTier = (index: number, field: string, value: number) => {
    setSaved(false);
    setTiers((prev) => prev.map((t, i) => i === index ? { ...t, [field]: value } : t));
  };

  const addTier = () => {
    setSaved(false);
    setTiers((prev) => [...prev, { thresholdHours: 12, roomRefundPercent: 25, equipmentRefundPercent: 25 }]);
  };

  const removeTier = (index: number) => {
    setSaved(false);
    setTiers((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const res = await fetch("/api/dashboard/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tiers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setSaved(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <div className="mb-8">
        <Link href="/dashboard" className="text-sm text-indigo-600 hover:underline mb-2 block">← Dashboard</Link>
        <h1 className="text-2xl font-bold text-slate-900">Cancellation Policy</h1>
        <p className="text-slate-500 text-sm mt-1">
          Define refund tiers based on notice hours before the booking start time.
          Policy is <strong>snapshotted onto each booking at confirmation</strong> — future edits don't affect existing confirmed bookings.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">{error}</div>
      )}
      {saved && (
        <div className="mb-5 p-3 bg-green-50 border border-green-200 text-green-700 rounded-lg text-sm flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          Policy saved! New version active for future confirmations.
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {/* Header row */}
        <div className="grid grid-cols-4 px-6 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wide gap-4">
          <div>Notice (hours)</div>
          <div>Room Refund %</div>
          <div>Equipment %</div>
          <div></div>
        </div>

        {/* Tiers */}
        <div className="divide-y divide-slate-100">
          {tiers.map((tier, i) => (
            <div key={i} className="grid grid-cols-4 px-6 py-4 items-center gap-4">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 text-xs">≥</span>
                <input
                  type="number"
                  min="0"
                  value={tier.thresholdHours}
                  onChange={(e) => updateTier(i, "thresholdHours", parseInt(e.target.value))}
                  className="w-20 px-2 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <span className="text-slate-400 text-xs">hrs</span>
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={tier.roomRefundPercent}
                  onChange={(e) => updateTier(i, "roomRefundPercent", parseInt(e.target.value))}
                  className="w-20 px-2 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <span className="text-slate-400 text-sm">%</span>
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={tier.equipmentRefundPercent}
                  onChange={(e) => updateTier(i, "equipmentRefundPercent", parseInt(e.target.value))}
                  className="w-20 px-2 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <span className="text-slate-400 text-sm">%</span>
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => removeTier(i)}
                  className="text-xs text-red-400 hover:text-red-600 transition-colors"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
          <button
            onClick={addTier}
            className="text-sm text-indigo-600 font-medium hover:underline flex items-center gap-1"
          >
            + Add tier
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="bg-indigo-600 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save Policy"}
          </button>
        </div>
      </div>

      <div className="mt-6 p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
        <strong>How it works:</strong> When a customer cancels, the system checks how many hours remain until the booking start time and applies the highest matching tier. Tiers are sorted from highest threshold down.
      </div>
    </div>
  );
}
