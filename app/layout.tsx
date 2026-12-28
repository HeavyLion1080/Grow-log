import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";
import { Suspense } from "react";
import { databaseBadge } from "./database-badge";
import { DatabaseStrip } from "./database-strip";
import { CountTaps } from "./taps/count-taps";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/**
 * The tab says "(test)" on the test database (T13c14), since tabs are where localhost and live get
 * mixed up. Read when the page is opened, like DatabaseStrip, which also makes every page wait for
 * the request: without that, Next.js refuses connection() here.
 */
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return {
    title: databaseBadge(process.env) === "dev" ? "Grow Log (test)" : "Grow Log",
    description: "Tracks plants from clone to harvest.",
    // A private grow behind a password (T74): keep it out of search engines.
    robots: { index: false, follow: false },
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Suspense fallback={null}>
          <DatabaseStrip />
        </Suspense>
        <Suspense fallback={null}>
          <CountTaps />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
