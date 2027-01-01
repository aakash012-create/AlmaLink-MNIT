import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/components/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "LinkUp MNIT — One Campus. All Generations. One Network.",
  description:
    "Independent student-built digital community connecting MNIT Jaipur students, postgraduate scholars, and verified alumni.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "LinkUp MNIT",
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
  let apiOrigin = "https://almalink-mnit.onrender.com";
  const rawApi = process.env.NEXT_PUBLIC_API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || "";
  if (rawApi) {
    try {
      apiOrigin = new URL(rawApi).origin;
    } catch {}
  }

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href={apiOrigin} crossOrigin="anonymous" />
        <link rel="dns-prefetch" href={apiOrigin} />
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
