import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://bird-iq.com"),
  title: {
    default: "Daily BirdIQ Challenge — Bird Identification by Sight & Sound",
    template: "%s · BirdIQ",
  },
  description:
    "Identify ten daily birds from a photograph and recording, share your spoiler-free score, then keep learning with adaptive regional practice.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "Daily BirdIQ Challenge",
    description:
      "Ten birds. One shared daily challenge by sight and sound.",
    url: "/",
    siteName: "BirdIQ",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Daily BirdIQ Challenge",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Daily BirdIQ Challenge",
    description: "Ten birds. One shared daily challenge by sight and sound.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
