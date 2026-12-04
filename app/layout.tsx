import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Makruk 64-Cell Grid Labeler",
  description: "Thai chess dataset annotator — label 64 cells from a single capture.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
