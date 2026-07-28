import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://bird-iq.com"),
  title: {
    default: "BirdIQ — Bird Identification Practice",
    template: "%s · BirdIQ",
  },
  description: "Adaptive regional bird identification practice by sight and sound.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "BirdIQ — Bird Identification Practice",
    description: "Adaptive regional bird identification practice by sight and sound.",
    url: "/",
    siteName: "BirdIQ",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "BirdIQ — Bird Identification Practice",
    description: "Adaptive regional bird identification practice by sight and sound.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
