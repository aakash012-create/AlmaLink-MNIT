import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/components/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "AlmaLink MNIT — One Campus. All Generations. One Network.",
  description:
    "Independent student-built digital community connecting MNIT Jaipur students, postgraduate scholars, and verified alumni.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "AlmaLink MNIT",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/almalink-logo-120.png", sizes: "120x120", type: "image/png" },
      { url: "/almalink-logo-192.png", sizes: "192x192", type: "image/png" },
      { url: "/almalink-logo-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/almalink-logo-120.png", sizes: "120x120", type: "image/png" },
      { url: "/almalink-logo-192.png", sizes: "192x192", type: "image/png" },
      { url: "/almalink-logo-512.png", sizes: "512x512", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#B85C43",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
