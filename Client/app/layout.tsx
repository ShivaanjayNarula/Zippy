import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "./ThemeProvider";
import Navbar from "./Navbar";
import { AppToaster } from "./AppToaster";
import { APP_DESCRIPTION, APP_NAME } from "@/lib/appInfo";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION,
  authors: [
    {
      name: "Shivaanjay Narula",
      url: "https://github.com/ShivaanjayNarula",
    },
  ],
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "black",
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
