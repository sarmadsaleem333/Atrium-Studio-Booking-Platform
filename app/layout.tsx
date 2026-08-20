import type { Metadata } from "next";
import "./globals.css";
import { NavBar } from "@/components/NavBar";

export const metadata: Metadata = {
  title: "Atrium — Studio Booking Platform",
  description: "Book world-class recording and creative studios",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-slate-50">
        <NavBar />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-slate-200 py-6 mt-12">
          <div className="max-w-7xl mx-auto px-6 text-center text-sm text-slate-500">
            © 2024 Atrium Studio Booking Platform — Built for the technical assessment
          </div>
        </footer>
      </body>
    </html>
  );
}
