import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Care Home Monitor",
  description: "Live traffic-light monitoring of residents, rooms and devices",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
