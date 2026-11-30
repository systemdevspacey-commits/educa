import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import "./globals.css";
import "./experience.css";
import "./management.css";

export const metadata: Metadata = {
  title: "Educa · Currículo e formação",
  description: "Currículo e estratégias, formação de professores e materiais didáticos em PDF.",
  icons: {
    icon: "/educa.svg",
    shortcut: "/educa.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className="antialiased">{children}</body>
    </html>
  );
}
