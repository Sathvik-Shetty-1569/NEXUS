import type { Metadata } from "next";
import { PRODUCT_NAME } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: `${PRODUCT_NAME} — Interview Console`,
  description: "AI-powered mock interview agent that asks, scores, and hands you a study plan.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        {/* Loaded via <link>, not next/font/google -- keeps this identical
            to the original static console's font loading, and avoids
            next/font needing network access at *build* time (which some
            CI/sandbox environments block). Runtime loading in the browser
            is unaffected. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font --
            deliberate: see the note above. next/font is intentionally not
            used here. */}
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,500;0,600;0,700;1,500;1,600&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
