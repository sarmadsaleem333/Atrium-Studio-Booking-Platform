import { prisma } from "@/lib/db";
import { cookies } from "next/headers";
import { decrypt } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { RoomsClient } from "./RoomsClient";

export default async function RoomsPage() {
  const cookieStore = await cookies();
  const session = await decrypt(cookieStore.get("session")?.value);

  if (!session || (session.role !== "VENUE_ADMIN" && session.role !== "VENUE_STAFF")) {
    redirect("/login");
  }

  const venueId = session.venueId!;
  const rooms = await prisma.room.findMany({
    where: { venueId },
    orderBy: { createdAt: "desc" },
  });

  return <RoomsClient initialRooms={rooms} venueId={venueId} canEdit={session.role === "VENUE_ADMIN"} />;
}
