import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";

import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Contour Learning Hub | Consultation booking for students",
    template: "%s | Contour Learning Hub",
  },
  description:
    "Book, reschedule, complete or cancel Contour student consultations in one place, with a read-only admin view for the whole team.",
  applicationName: "Contour Learning Hub",
};

export const viewport: Viewport = {
  themeColor: "#fff9f1",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${manrope.variable} h-full`}>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {children}
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
