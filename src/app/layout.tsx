import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Stockyard — Inventory & Invoice Management",
    template: "%s · Stockyard",
  },
  description:
    "Inventory and invoicing for retail merchants: live stock ledger, atomic invoice billing, low-stock alerts, print-ready PDF invoices and CSV exports.",
  keywords: [
    "inventory management",
    "invoicing",
    "retail",
    "small business",
    "stock control",
    "Next.js",
    "PostgreSQL",
  ],
  authors: [{ name: "Stockyard" }],
  openGraph: {
    title: "Stockyard — Inventory & Invoice Management",
    description:
      "Track stock, issue invoices and get paid. Built with Next.js, Drizzle ORM and PostgreSQL.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#141a19",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-paper text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
