import type { Metadata } from "next";

import "./globals.css";
import { ThemeProvider } from "./theme-provider";

const titleFont = { variable: "--font-title" };
const bodyFont = { variable: "--font-body" };

export const metadata: Metadata = {
  title: "Aurus Live Dashboard",
  description: "Real-time Bitcoin intelligence dashboard",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${titleFont.variable} ${bodyFont.variable} min-h-screen transition-all duration-300`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
