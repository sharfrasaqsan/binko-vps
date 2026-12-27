"use client";

const WHATSAPP_DIGITS = (
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? ""
).replace(/\D/g, "");

interface WhatsAppSupportButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

export function WhatsAppSupportButton({
  compact = false,
  fullWidth = false,
}: WhatsAppSupportButtonProps) {
  if (!WHATSAPP_DIGITS) {
    return null;
  }

  const href = `https://wa.me/${WHATSAPP_DIGITS}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="WhatsApp support"
      className={`inline-flex items-center justify-center gap-2 rounded-xl bg-teal-soft font-medium text-teal-text transition-opacity hover:opacity-90 ${
        compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-sm"
      } ${fullWidth ? "w-full" : ""}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={compact ? "h-4 w-4 shrink-0" : "h-4 w-4 shrink-0"}
        aria-hidden="true"
      >
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      </svg>
      <span>{compact ? "Support" : "WhatsApp support"}</span>
    </a>
  );
}
