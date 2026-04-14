import type { Metadata } from "next";

import "./globals.css";

// Use CSS variables with system fonts instead of external Google Fonts
const titleFont = { variable: "--font-title" };
const bodyFont = { variable: "--font-body" };

export const metadata: Metadata = {
  title: "Aurus Live Dashboard",
  description: "Real-time Bitcoin intelligence dashboard"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${titleFont.variable} ${bodyFont.variable} min-h-screen`}>
        {children}
      </body>
    </html>
  );
}
