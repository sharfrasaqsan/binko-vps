import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Orders",
  description: "Review pending orders and manage order history",
  robots: { index: false, follow: false },
};

export default function AdminOrdersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
