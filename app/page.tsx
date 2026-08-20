import { prisma } from "@/lib/db";
import Link from "next/link";

function AmenityBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
      {label}
    </span>
  );
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string; capacity?: string; amenity?: string }>;
}) {
  const params = await searchParams;
  const city = params.city || "";
  const capacity = params.capacity ? parseInt(params.capacity) : 0;
  const amenity = params.amenity || "";

  const rooms = await prisma.room.findMany({
    where: {
      ...(capacity > 0 ? { capacity: { gte: capacity } } : {}),
      ...(amenity ? { amenities: { has: amenity } } : {}),
      venue: {
        ...(city ? { city: { contains: city, mode: "insensitive" } } : {}),
      },
    },
    include: { venue: true },
    take: 24,
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      {/* Hero */}
      <div className="text-center mb-10">
        <h1 className="text-4xl font-bold text-slate-900 mb-3">
          Find your perfect studio
        </h1>
        <p className="text-slate-500 text-lg">
          Search across {rooms.length > 0 ? "hundreds of" : ""} professional recording and creative spaces
        </p>
      </div>

      {/* Search filters */}
      <form className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">City</label>
            <input
              name="city"
              defaultValue={city}
              placeholder="e.g. New York, London…"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Min Capacity</label>
            <input
              name="capacity"
              type="number"
              min="1"
              defaultValue={capacity || ""}
              placeholder="Any"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Amenity</label>
            <input
              name="amenity"
              defaultValue={amenity}
              placeholder="e.g. Piano, Drum Kit…"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            Search
          </button>
        </div>
      </form>

      {/* Results */}
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-lg font-semibold text-slate-800">
          {rooms.length} {rooms.length === 1 ? "Studio" : "Studios"} found
        </h2>
        {(city || capacity > 0 || amenity) && (
          <Link href="/" className="text-sm text-indigo-600 hover:underline">
            Clear filters
          </Link>
        )}
      </div>

      {rooms.length === 0 ? (
        <div className="text-center py-20 text-slate-400">
          <svg className="w-12 h-12 mx-auto mb-4 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p className="text-lg font-medium">No studios found</p>
          <p className="text-sm mt-1">Try adjusting your search filters</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {rooms.map((room) => (
            <Link
              href={`/rooms/${room.id}`}
              key={room.id}
              className="group bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-md hover:border-indigo-200 transition-all duration-200"
            >
              {/* Placeholder image */}
              <div className="h-48 bg-gradient-to-br from-indigo-100 via-violet-100 to-purple-100 flex items-center justify-center">
                <svg className="w-16 h-16 text-indigo-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                </svg>
              </div>
              <div className="p-5">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors">
                      {room.name}
                    </h3>
                    <p className="text-sm text-slate-500 mt-0.5">{room.venue.name} · {room.venue.city}</p>
                  </div>
                  <span className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded-full font-medium ml-2 flex-shrink-0">
                    Cap: {room.capacity}
                  </span>
                </div>
                {room.amenities.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {room.amenities.slice(0, 3).map((a) => (
                      <AmenityBadge key={a} label={a} />
                    ))}
                    {room.amenities.length > 3 && (
                      <span className="text-xs text-slate-400">+{room.amenities.length - 3} more</span>
                    )}
                  </div>
                )}
                <div className="mt-4 flex items-center text-indigo-600 text-sm font-medium">
                  Book this studio
                  <svg className="w-4 h-4 ml-1 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
