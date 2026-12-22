import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "./ThemeProvider";
import Navbar from "./Navbar";
import { AppToaster } from "./AppToaster";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Zippy",
  description: "P2P file sharing app.",
  authors: [
    {
      name: "Shivaanjay Narula",
      url: "https://github.com/ShivaanjayNarula",
    },
  ],
  appleWebApp: {
    capable: true,
    title: "Zippy",
    statusBarStyle: "black-translucent",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <Navbar />
          {children}
        </ThemeProvider>
        <AppToaster />
      </body>
    </html>
  );
}
