import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WiFi Survey Assessment 2026 — National Broadband Panel",
  description:
    "Participate in the 2026 national WiFi survey. Measure your connection quality and help build an accurate picture of broadband performance across the country.",
  robots: { index: false, follow: false },
  openGraph: {
    title: "WiFi Survey Assessment 2026",
    description: "Take part in the 2026 national broadband performance survey.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#070d14",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
