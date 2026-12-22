import type { Metadata } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import { Toaster } from "@/components/ui/toast";
import "./globals.css";

const sans = Inter({ variable: "--font-ui", subsets: ["latin"] });
const serif = Source_Serif_4({ variable: "--font-doc", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Secure Docs",
  description: "A shared page for drafts, plans and lists.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} antialiased`}>
      <body className="min-h-screen">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
