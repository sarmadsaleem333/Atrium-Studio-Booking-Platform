"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function CancelButton({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  if (!confirmed) {
    return (
      <button
        onClick={() => setConfirmed(true)}
        className="text-sm text-red-600 border border-red-200 px-4 py-2 rounded-lg font-medium hover:bg-red-50 transition-colors"
      >
        Cancel
      </button>
    );
  }

  const handleCancel = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      router.refresh();
    } catch (err: any) {
      alert(err.message || "Cancellation failed");
    } finally {
      setLoading(false);
      setConfirmed(false);
    }
  };

  return (
    <div className="flex gap-2">
      <button
        onClick={() => setConfirmed(false)}
        className="text-xs text-slate-500 px-2 py-1.5 rounded-lg hover:bg-slate-100 transition-colors"
      >
        Keep
      </button>
      <button
        onClick={handleCancel}
        disabled={loading}
        className="text-xs bg-red-600 text-white px-3 py-1.5 rounded-lg font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
      >
        {loading ? "Cancelling…" : "Confirm Cancel"}
      </button>
    </div>
  );
}
