import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Licence Key — Verification Server & Admin Panel",
  description: "HWID License Key Verification & Force Update Control Server for Vercel",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
