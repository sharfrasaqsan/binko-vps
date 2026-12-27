import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Setup guide",
  robots: { index: false, follow: false },
};

export default function GuideLayout({ children }: { children: ReactNode }) {
  return children;
}
