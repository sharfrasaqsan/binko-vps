import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Accounts",
  description: "View customer accounts, VPN connections, and usage",
  robots: { index: false, follow: false },
};

export default function AdminClientsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
