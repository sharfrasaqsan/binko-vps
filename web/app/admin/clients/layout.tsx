import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Clients",
  description: "View client data usage, subscriptions, and profiles",
  robots: { index: false, follow: false },
};

export default function AdminClientsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
