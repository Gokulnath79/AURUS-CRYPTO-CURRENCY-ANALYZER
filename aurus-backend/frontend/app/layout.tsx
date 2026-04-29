import type { Metadata } from "next";
import { Manrope, Space_Grotesk } from "next/font/google";

import "./globals.css";
import { ThemeProvider } from "./theme-provider";

const titleFont = Space_Grotesk({ subsets: ["latin"], variable: "--font-title" });
const bodyFont = Manrope({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Aurus | Real-Time Crypto Intelligence",
  description: "Premium real-time multi-coin analytics platform with AI and sentiment intelligence",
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
