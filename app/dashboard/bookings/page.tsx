import { prisma } from "@/lib/db";
import { cookies } from "next/headers";
import { decrypt } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import Link from "next/link";

const STATUS_COLOR: Record<string, string> = {
  CONFIRMED: "bg-green-100 text-green-700",
  HELD: "bg-yellow-100 text-yellow-700",
  PENDING_PAYMENT: "bg-orange-100 text-orange-700",
  COMPLETED: "bg-slate-100 text-slate-600",
  CANCELLED: "bg-red-100 text-red-600",
  REFUNDED: "bg-purple-100 text-purple-700",
  EXPIRED: "bg-gray-100 text-gray-500",
  FAILED: "bg-red-100 text-red-600",
};

export default async function DashboardBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const cookieStore = await cookies();
  const session = await decrypt(cookieStore.get("session")?.value);

  if (!session || (session.role !== "VENUE_ADMIN" && session.role !== "VENUE_STAFF")) {
    redirect("/login");
  }

  const params = await searchParams;
  const statusFilter = params.status;
  const venueId = session.venueId!;

  const bookings = await prisma.booking.findMany({
    where: {
      venueId,
      ...(statusFilter ? { status: statusFilter as any } : {}),
    },
    include: {
      room: true,
      user: { select: { name: true, email: true } },
      payments: true,
    },
    orderBy: { startTime: "desc" },
    take: 50,
  });

  const statuses = ["HELD", "PENDING_PAYMENT", "CONFIRMED", "COMPLETED", "CANCELLED", "REFUNDED", "EXPIRED", "FAILED"];

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      <div className="flex items-center justify-between mb-8">
        <div>
          <Link href="/dashboard" className="text-sm text-indigo-600 hover:underline mb-2 block">← Dashboard</Link>
          <h1 className="text-2xl font-bold text-slate-900">Bookings</h1>
          <p className="text-slate-500 text-sm mt-0.5">All bookings for your venue</p>
        </div>
      </div>

      {/* Status filter tabs */}
      <div className="flex gap-2 mb-6 flex-wrap">
        <Link
          href="/dashboard/bookings"
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${!statusFilter ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
        >
          All
        </Link>
        {statuses.map((s) => (
          <Link
            key={s}
            href={`/dashboard/bookings?status=${s}`}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${statusFilter === s ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            {s.replace("_", " ")}
          </Link>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {bookings.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-sm">No bookings found.</div>
        ) : (
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Guest</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Room</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Date</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.map((b) => {
                const charge = b.payments.find((p) => p.kind === "CHARGE");
                return (
                  <tr key={b.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-800 text-sm">{b.user.name}</p>
                      <p className="text-xs text-slate-400">{b.user.email}</p>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-700">{b.room.name}</td>
                    <td className="px-5 py-4 text-sm text-slate-700">
                      {new Date(b.startTime).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      <span className="text-slate-400 block text-xs">
                        {new Date(b.startTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })} –{" "}
                        {new Date(b.endTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <span className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_COLOR[b.status] || "bg-gray-100 text-gray-600"}`}>
                        {b.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right text-sm font-medium text-slate-800">
                      {charge ? `$${(charge.amount / 100).toFixed(2)}` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
