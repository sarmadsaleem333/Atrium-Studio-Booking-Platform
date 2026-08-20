"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function RoleSwitcher() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const switchRole = async (role: string) => {
    setLoading(true);
    await fetch("/api/auth/mock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role })
    });
    setLoading(false);
    
    if (role === "CUSTOMER") router.push("/");
    else if (role === "VENUE_ADMIN") router.push("/dashboard/policy");
    else if (role === "PLATFORM_ADMIN") router.push("/admin");
    
    router.refresh();
  };

  return (
    <div className="bg-gray-100 p-2 flex gap-4 justify-center items-center text-sm border-b">
      <span className="font-bold">Mock Login:</span>
      <button disabled={loading} onClick={() => switchRole("CUSTOMER")} className="text-blue-600 hover:underline">Customer</button>
      <button disabled={loading} onClick={() => switchRole("VENUE_ADMIN")} className="text-blue-600 hover:underline">Venue Admin</button>
      <button disabled={loading} onClick={() => switchRole("PLATFORM_ADMIN")} className="text-blue-600 hover:underline">Platform Admin</button>
    </div>
  );
}
