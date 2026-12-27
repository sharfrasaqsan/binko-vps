import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Help",
  robots: { index: false, follow: false },
};

export default function HelpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
