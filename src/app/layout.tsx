import type { Metadata } from "next";
import { Cinzel, Kanit } from "next/font/google";
import "./globals.css";

const kanit = Kanit({
  variable: "--font-kanit",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "600", "700"],
});

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
  weight: ["600", "800"],
});

export const metadata: Metadata = {
  title: "ACT · Opening Ceremony",
  description: "Swipe to open — 125th Anniversary",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${kanit.variable} ${cinzel.variable} h-full antialiased`}>
      <body className="h-full overflow-hidden bg-black">{children}</body>
    </html>
  );
}
