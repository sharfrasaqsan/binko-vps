import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "FAQ",
  robots: { index: false, follow: false },
};

export default function FaqLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
