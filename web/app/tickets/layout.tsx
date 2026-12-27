import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Support Tickets",
  robots: { index: false, follow: false },
};

export default function TicketsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
