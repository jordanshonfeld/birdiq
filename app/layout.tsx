import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "BirdIQ — Midwest Bird Study",
    template: "%s · BirdIQ",
  },
  description: "Adaptive regional bird identification practice by sight and sound.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
