import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Student Connectivity Survey 2026 — School IT Department",
  description:
    "School survey on home internet reliability for Years 7–13. Tell the IT department how well online homework and lessons work where you live.",
  robots: { index: false, follow: false },
  openGraph: {
    title: "Student Connectivity Survey 2026",
    description: "Help the school IT department understand home internet reliability.",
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
