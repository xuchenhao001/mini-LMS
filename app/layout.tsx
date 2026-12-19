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
    default: "Contour Learning Hub | Consultation booking and feedback",
    template: "%s | Contour Learning Hub",
  },
  description:
    "Check your brief, book a consultation with a tutor, manage your schedule, share feedback and coordinate follow-up — with role-scoped workspaces for students, tutors and admin teams.",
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
        <Toaster position="bottom-right" richColors closeButton />
      </body>
    </html>
  );
}
