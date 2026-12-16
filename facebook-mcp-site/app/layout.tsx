import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Social Analytics Dashboard",
  description: "Facebook and TikTok audience and engagement totals in one clear dashboard.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
