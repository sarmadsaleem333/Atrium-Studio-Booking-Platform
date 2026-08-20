import { prisma } from "@/lib/db";
import { cookies } from "next/headers";
import { decrypt } from "@/lib/auth/session";
import Link from "next/link";
import { redirect } from "next/navigation";

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const session = await decrypt(cookieStore.get("session")?.value);

  if (!session || (session.role !== "VENUE_ADMIN" && session.role !== "VENUE_STAFF")) {
    redirect("/login");
  }

  const venueId = session.venueId!;

  const [venue, roomCount, bookingCount, recentBookings] = await Promise.all([
    prisma.venue.findUnique({ where: { id: venueId } }),
    prisma.room.count({ where: { venueId } }),
    prisma.booking.count({ where: { venueId } }),
    prisma.booking.findMany({
      where: { venueId },
      include: { room: true, user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);

  const revenue = await prisma.payment.aggregate({
    where: { booking: { venueId }, kind: "CHARGE" },
    _sum: { amount: true },
  });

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

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <p className="text-sm text-slate-500 mb-1">Venue Dashboard</p>
          <h1 className="text-2xl font-bold text-slate-900">{venue?.name || "My Venue"}</h1>
          <p className="text-slate-500 text-sm mt-0.5">{venue?.city}</p>
        </div>
        <span className={`px-3 py-1.5 rounded-full text-sm font-medium ${session.role === "VENUE_ADMIN" ? "bg-orange-100 text-orange-700" : "bg-green-100 text-green-700"}`}>
          {session.role.replace("_", " ")}
        </span>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <p className="text-sm text-slate-500 mb-1">Total Rooms</p>
          <p className="text-3xl font-bold text-slate-900">{roomCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <p className="text-sm text-slate-500 mb-1">Total Bookings</p>
          <p className="text-3xl font-bold text-slate-900">{bookingCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <p className="text-sm text-slate-500 mb-1">Total Revenue</p>
          <p className="text-3xl font-bold text-slate-900">
            ${((revenue._sum.amount || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </p>
        </div>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
        {[
          { label: "Manage Rooms", href: "/dashboard/rooms", icon: "🎙️", desc: "Add or edit rooms" },
          { label: "Equipment", href: "/dashboard/equipment", icon: "🎛️", desc: "Manage inventory" },
          { label: "Refund Policy", href: "/dashboard/policy", icon: "📋", desc: "Set cancellation tiers" },
          { label: "All Bookings", href: "/dashboard/bookings", icon: "📅", desc: "Filter & search" },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 hover:shadow-sm transition-all group"
          >
            <div className="text-2xl mb-2">{item.icon}</div>
            <p className="font-semibold text-slate-800 group-hover:text-indigo-600 transition-colors">{item.label}</p>
            <p className="text-xs text-slate-400 mt-0.5">{item.desc}</p>
          </Link>
        ))}
      </div>

      {/* Recent bookings */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">Recent Bookings</h2>
          <Link href="/dashboard/bookings" className="text-sm text-indigo-600 hover:underline">View all</Link>
        </div>
        <div className="divide-y divide-slate-100">
          {recentBookings.length === 0 ? (
            <div className="px-6 py-12 text-center text-slate-400 text-sm">No bookings yet</div>
          ) : (
            recentBookings.map((b) => (
              <div key={b.id} className="px-6 py-4 flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-800">{b.user.name}</p>
                  <p className="text-sm text-slate-500">{b.room.name} · {new Date(b.startTime).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</p>
                </div>
                <span className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_COLOR[b.status] || "bg-gray-100 text-gray-600"}`}>
                  {b.status}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
