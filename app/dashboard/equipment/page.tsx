import { prisma } from "@/lib/db";
import { cookies } from "next/headers";
import { decrypt } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import Link from "next/link";
import { EquipmentClient } from "./EquipmentClient";

export default async function EquipmentPage() {
  const cookieStore = await cookies();
  const session = await decrypt(cookieStore.get("session")?.value);

  if (!session || (session.role !== "VENUE_ADMIN" && session.role !== "VENUE_STAFF")) {
    redirect("/login");
  }

  const venueId = session.venueId!;

  const equipmentTypes = await prisma.equipmentType.findMany({
    where: { venueId },
    include: { _count: { select: { units: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <EquipmentClient
      initialTypes={equipmentTypes.map((et) => ({ ...et, unitCount: et._count.units }))}
      canEdit={session.role === "VENUE_ADMIN"}
    />
  );
}
