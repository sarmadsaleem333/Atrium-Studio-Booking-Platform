"use client";

import { useState, use, useEffect } from "react";
import { useRouter } from "next/navigation";

type Room = {
  id: string;
  name: string;
  capacity: number;
  amenities: string[];
  venue: { id: string; name: string; city: string };
};

type EquipmentType = {
  id: string;
  name: string;
  description: string | null;
  _count?: { units: number };
};

function toDateTimeLocalValue(date: Date) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function getDefaultStart() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  return toDateTimeLocalValue(date);
}

function getDefaultEnd() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(12, 0, 0, 0);
  return toDateTimeLocalValue(date);
}

export default function RoomBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id: roomId } = use(params);

  const [room, setRoom] = useState<Room | null>(null);
  const [equipment, setEquipment] = useState<EquipmentType[]>([]);
  const [startTime, setStartTime] = useState(getDefaultStart);
  const [endTime, setEndTime] = useState(getDefaultEnd);
  const [selectedEq, setSelectedEq] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/rooms/${roomId}`)
      .then((r) => r.json())
      .then((d) => {
        setRoom(d.room);
        setEquipment(d.equipment || []);
        setPageLoading(false);
      })
      .catch(() => setPageLoading(false));
  }, [roomId]);

  const setEqQty = (id: string, qty: number) => {
    setSelectedEq((prev) => ({ ...prev, [id]: qty }));
  };

  const handleHold = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const eqLineItems = Object.entries(selectedEq)
      .filter(([, qty]) => qty > 0)
      .map(([equipmentTypeId, quantity]) => ({ equipmentTypeId, quantity }));

    try {
      const res = await fetch("/api/bookings/hold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId,
          startTime: new Date(startTime).toISOString(),
          endTime: new Date(endTime).toISOString(),
          timeZoneOffsetMinutes: new Date(startTime).getTimezoneOffset(),
          equipment: eqLineItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        throw new Error(data.error || "Failed to hold room");
      }
      router.push(`/checkout/${data.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to hold room");
    } finally {
      setLoading(false);
    }
  };

  if (pageLoading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-16 flex justify-center">
        <div className="flex items-center gap-3 text-slate-400">
          <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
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
          Loading studio details…
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-16 text-center text-slate-400">
        Studio not found.
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      {/* Room header */}
      <div className="bg-linear-to-br from-indigo-100 via-violet-100 to-purple-100 rounded-2xl h-64 flex items-center justify-center mb-8">
        <svg
          className="w-20 h-20 text-indigo-300"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={0.8}
            d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
          />
        </svg>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Room info */}
        <div className="lg:col-span-2">
          <div className="mb-2 flex items-center gap-2 text-sm text-slate-500">
            <span>{room.venue.name}</span>
            <span>·</span>
            <span>{room.venue.city}</span>
          </div>
          <h1 className="text-3xl font-bold text-slate-900 mb-3">{room.name}</h1>
          <div className="flex items-center gap-4 text-slate-600 mb-6">
            <div className="flex items-center gap-1.5">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
              Capacity: {room.capacity} people
            </div>
          </div>

          {room.amenities.length > 0 && (
            <div className="mb-8">
              <h3 className="font-semibold text-slate-800 mb-3">Amenities</h3>
              <div className="flex flex-wrap gap-2">
                {room.amenities.map((a) => (
                  <span
                    key={a}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-sm font-medium"
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>
          )}

          {equipment.length > 0 && (
            <div>
              <h3 className="font-semibold text-slate-800 mb-3">Available Equipment</h3>
              <div className="space-y-2">
                {equipment.map((eq) => (
                  <div
                    key={eq.id}
                    className="flex items-center justify-between p-3 bg-white border border-slate-200 rounded-xl"
                  >
                    <div>
                      <p className="font-medium text-slate-800">{eq.name}</p>
                      {eq.description && <p className="text-xs text-slate-500">{eq.description}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEqQty(eq.id, Math.max(0, (selectedEq[eq.id] || 0) - 1))}
                        className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center text-sm font-bold"
                      >
                        −
                      </button>
                      <span className="w-6 text-center font-medium text-slate-800">
                        {selectedEq[eq.id] || 0}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEqQty(eq.id, (selectedEq[eq.id] || 0) + 1)}
                        className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-600 hover:bg-indigo-200 flex items-center justify-center text-sm font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Booking form */}
        <div>
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sticky top-24 shadow-sm">
            <h3 className="font-bold text-slate-900 text-lg mb-5">Book this studio</h3>

            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
                {error}
              </div>
            )}

            <form onSubmit={handleHold} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Start time</label>
                <input
                  type="datetime-local"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">End time</label>
                <input
                  type="datetime-local"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <p className="text-xs text-slate-400">
                Must be on :00 or :30 boundary · 1–8 hours · 1hr–90 days ahead
              </p>

              <div className="border-t border-slate-100 pt-4">
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-slate-600">Estimated total</span>
                  <span className="font-semibold text-slate-900">$150.00</span>
                </div>
                <p className="text-xs text-slate-400 mb-4">Final price shown at checkout</p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-indigo-600 text-white py-3 rounded-xl font-semibold hover:bg-indigo-700 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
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
                    Holding…
                  </>
                ) : (
                  "Reserve & Proceed to Pay"
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
