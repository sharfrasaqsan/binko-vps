import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Leads",
  description: "Manage invited prospects and trial leads",
  robots: { index: false, follow: false },
};

export default function AdminLeadsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
