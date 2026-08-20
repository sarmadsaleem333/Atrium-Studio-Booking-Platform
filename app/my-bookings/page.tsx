import { prisma } from "@/lib/db";
import { cookies } from "next/headers";
import { decrypt } from "@/lib/auth/session";
import Link from "next/link";
import { CancelButton } from "./CancelButton";

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  HELD: { label: "Held", color: "bg-yellow-100 text-yellow-700" },
  PENDING_PAYMENT: { label: "Awaiting Payment", color: "bg-orange-100 text-orange-700" },
  CONFIRMED: { label: "Confirmed", color: "bg-green-100 text-green-700" },
  COMPLETED: { label: "Completed", color: "bg-slate-100 text-slate-600" },
  EXPIRED: { label: "Expired", color: "bg-red-100 text-red-600" },
  FAILED: { label: "Failed", color: "bg-red-100 text-red-600" },
  CANCELLED: { label: "Cancelled", color: "bg-slate-100 text-slate-500" },
  REFUNDED: { label: "Refunded", color: "bg-purple-100 text-purple-700" },
};

export default async function MyBookingsPage() {
  const cookieStore = await cookies();
  const session = await decrypt(cookieStore.get("session")?.value);

  if (!session) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-20 text-center">
        <p className="text-slate-500 mb-4">Please sign in to view your bookings.</p>
        <Link href="/login" className="inline-block bg-indigo-600 text-white px-5 py-2.5 rounded-lg font-medium hover:bg-indigo-700 transition-colors">
          Sign In
        </Link>
      </div>
    );
  }

  const bookings = await prisma.booking.findMany({
    where: { userId: session.userId },
    include: { room: { include: { venue: true } }, payments: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
          <p className="text-slate-500 mt-1">{bookings.length} total bookings</p>
        </div>
        <Link href="/" className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors">
          + Book a Studio
        </Link>
      </div>

      {bookings.length === 0 ? (
        <div className="text-center py-20 text-slate-400">
          <svg className="w-12 h-12 mx-auto mb-4 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <p className="text-lg font-medium">No bookings yet</p>
          <p className="text-sm mt-1 mb-6">Book your first studio session to get started</p>
          <Link href="/" className="bg-indigo-600 text-white px-5 py-2.5 rounded-lg font-medium hover:bg-indigo-700 transition-colors inline-block">
            Search Studios
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => {
            const statusInfo = STATUS_CONFIG[booking.status] || { label: booking.status, color: "bg-gray-100 text-gray-600" };
            const refundable = booking.status === "CONFIRMED";
            const charge = booking.payments.find((p) => p.kind === "CHARGE");
            const refund = booking.payments.find((p) => p.kind === "REFUND");

            return (
              <div key={booking.id} className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="font-semibold text-slate-900">{booking.room.name}</h3>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusInfo.color}`}>
                        {statusInfo.label}
                      </span>
                    </div>
                    <p className="text-sm text-slate-500 mb-3">
                      {booking.room.venue.name} · {booking.room.venue.city}
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <span className="text-slate-400">Date</span>
                        <p className="font-medium text-slate-700">
                          {new Date(booking.startTime).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Time</span>
                        <p className="font-medium text-slate-700">
                          {new Date(booking.startTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })} –{" "}
                          {new Date(booking.endTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                      {charge && (
                        <div>
                          <span className="text-slate-400">Paid</span>
                          <p className="font-medium text-slate-700">${(charge.amount / 100).toFixed(2)}</p>
                        </div>
                      )}
                      {refund && (
                        <div>
                          <span className="text-slate-400">Refunded</span>
                          <p className="font-medium text-green-700">${(refund.amount / 100).toFixed(2)}</p>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    {booking.status === "HELD" || booking.status === "PENDING_PAYMENT" ? (
                      <Link
                        href={`/checkout/${booking.id}`}
                        className="text-sm bg-indigo-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-indigo-700 transition-colors"
                      >
                        Complete Payment
                      </Link>
                    ) : null}
                    {refundable && <CancelButton bookingId={booking.id} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
