import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Tickets",
  description: "Respond to client support tickets",
  robots: { index: false, follow: false },
};

export default function AdminTicketsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
