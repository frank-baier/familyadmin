/** Root layout shared by all FamilyAdmin apps (portal and module apps). */
import type { Metadata, Viewport } from "next";
import "../globals.css";
import { headers } from "next/headers";
import { parseHost } from "../modules";

export async function generateMetadata(): Promise<Metadata> {
  const { module } = parseHost((await headers()).get("host") ?? "");
  const name = module?.name ?? "FamilyAdmin";
  return {
    title: module ? name : "FamilyAdmin — Baier Family Hub",
    description: "Der private Verwaltungsbereich für die Familie Baier.",
    appleWebApp: { title: name },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#f4f2ec",
  viewportFit: "cover",
};

export function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
