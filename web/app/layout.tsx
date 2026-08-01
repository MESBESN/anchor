import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Anchor",
  description: "A journal for the lessons you keep having to relearn.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
