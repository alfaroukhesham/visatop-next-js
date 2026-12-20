import type { FC } from "react";

interface IPaymentMarkProps {
  label: string;
}

const frame = "inline-flex h-5 shrink-0 items-center";

/** Visa wordmark drawn as paths, so the row stays an icon. */
export const VisaMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 48 16" className={`${frame} w-8`} role="img" aria-label={label}>
    <rect width="48" height="16" rx="2" fill="#1434CB" />
    <path
      fill="#fff"
      d="M18.7 11.5 20.4 4.5h2.2L21 11.5h-2.3Zm8.7-6.7c-.4-.2-1.1-.3-1.9-.3-2.1 0-3.6 1-3.6 2.4 0 1 .9 1.6 1.8 1.9.8.4 1.1.6 1.1.9 0 .4-.6.7-1.3.7-.8 0-1.3-.1-2-.4l-.3-.1-.3 1.7c.5.2 1.5.4 2.5.4 2.2 0 3.7-1 3.7-2.5 0-.8-.6-1.4-1.8-1.9-.7-.3-1.2-.6-1.2-.9 0-.3.4-.6 1.2-.6.7 0 1.2.1 1.6.3l.2.1.3-1.7Zm6.2-.3h-1.7c-.5 0-.9.1-1.1.7L27.6 11.5h2.3l.5-1.2h2.8l.3 1.2h2L33.6 4.5Zm-2.4 4.5.8-2.3.5 2.3h-1.3ZM19 4.5l-2.1 4.7-.2-1.2C16.2 6.8 15 5.6 13.7 5l1.9 6.5h2.3l3.5-7H19Z"
    />
    <path fill="#F9A533" d="M13.5 4.5H9.8l-.1.4c2.4.5 3.9 1.8 4.5 3.4l-.7-2.9c-.1-.5-.5-.8-.9-.9Z" />
  </svg>
);

/** Mastercard interlocking circles. */
export const MastercardMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 32 20" className={`${frame} w-7`} role="img" aria-label={label}>
    <rect width="32" height="20" rx="2" fill="#fff" stroke="#E5E7EB" />
    <circle cx="13" cy="10" r="6" fill="#EB001B" />
    <circle cx="19" cy="10" r="6" fill="#F79E1B" />
    <path d="M16 5.2a6 6 0 0 1 0 9.6 6 6 0 0 1 0-9.6Z" fill="#FF5F00" />
  </svg>
);

/** American Express blue badge. The letters are paths, not a text label. */
export const AmexMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 46 16" className={`${frame} w-8`} role="img" aria-label={label}>
    <rect width="46" height="16" rx="2" fill="#2E77BC" />
    <path fill="#fff" d="M4 12.2 6.6 4h1.8L11.1 12.2H9.3l-.5-1.6H6.3l-.5 1.6H4Zm2.7-3h1.6L7.5 6.6 6.7 9.2Z" />
    <path fill="#fff" d="M12.2 12.2V4h1.6l1.7 3.4L17.2 4h1.6v8.2h-1.4V6.6L16 9.4h-.8l-1.4-2.8v5.6h-1.6Z" />
    <path fill="#fff" d="M20.2 4h4.2v1.4h-2.6v1.6h2.4v1.3h-2.4v1.5h2.7v1.4h-4.3V4Z" />
    <path fill="#fff" d="M25.6 4h1.7l1.6 2.7L30.5 4H32.2l-2.5 4.1 2.6 4.1h-1.7l-1.7-2.8-1.7 2.8h-1.7l2.6-4.1L25.6 4Z" />
  </svg>
);

/** Discover’s orange circle, without a written name. */
export const DiscoverMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 36 16" className={`${frame} w-8`} role="img" aria-label={label}>
    <rect width="36" height="16" rx="2" fill="#fff" stroke="#E5E7EB" />
    <circle cx="24" cy="8" r="6" fill="#F76B1C" />
    <path fill="#fff" d="M24 3.4a4.6 4.6 0 0 1 3.2 8 6 6 0 0 0 0-8A4.6 4.6 0 0 1 24 3.4Z" opacity="0.45" />
  </svg>
);

export const ApplePayMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 28 18" className={`${frame} w-7`} role="img" aria-label={label}>
    <rect width="28" height="18" rx="3" fill="#000" />
    <path
      fill="#fff"
      transform="translate(6.2 1.2)"
      d="M8.2 4.4c.4-.5.7-1.2.6-1.9-.6 0-1.3.4-1.7.9-.4.4-.7 1.1-.6 1.8.7.1 1.3-.3 1.7-.8Zm.6 1c-.9-.1-1.7.5-2.1.5s-1.1-.5-1.9-.5c-.9 0-1.8.6-2.3 1.4-1 1.7-.3 4.2.7 5.6.5.7 1.1 1.4 1.8 1.4.7 0 1-.5 1.9-.5s1.1.5 1.9.5 1.3-.7 1.8-1.4c.6-.8.8-1.6.8-1.6s-1.6-.6-1.6-2.4c0-1.5 1.2-2.2 1.3-2.3-.7-1.1-1.8-1.2-2.2-1.2Z"
    />
  </svg>
);

export const GooglePayMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 28 18" className={`${frame} w-7`} role="img" aria-label={label}>
    <rect width="28" height="18" rx="3" fill="#fff" stroke="#DADCE0" />
    <path fill="#4285F4" d="M18.2 9.1c0-.3 0-.6-.1-.9h-3.6v1.7h2.1c-.1.5-.4 1-.8 1.3v1.1h1.3c.8-.7 1.1-1.8 1.1-3.2Z" />
    <path fill="#34A853" d="M14.5 13.6c1.1 0 2-.4 2.6-1l-1.3-1c-.3.2-.8.4-1.3.4-1 0-1.9-.7-2.2-1.6H11v1c.6 1.2 1.9 2.2 3.5 2.2Z" />
    <path fill="#FBBC05" d="M12.3 10.4a2.2 2.2 0 0 1 0-1.4v-1H11c-.3.5-.4 1.1-.4 1.7s.1 1.2.4 1.7l1.3-1Z" />
    <path fill="#EA4335" d="M14.5 7.4c.6 0 1.1.2 1.5.6l1.1-1.1c-.7-.6-1.6-1-2.6-1-1.6 0-2.9 1-3.5 2.2l1.3 1c.3-.9 1.2-1.7 2.2-1.7Z" />
  </svg>
);

export const ZiinaMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 28 18" className={`${frame} w-7`} role="img" aria-label={label}>
    <rect width="28" height="18" rx="3" fill="#6D28D9" />
    <path
      fill="#fff"
      d="M8.5 5.2h8.2l-5.6 6.2h5.4v1.6H8.2l5.7-6.2H8.5V5.2Z"
    />
  </svg>
);

const CARD_NETWORKS = [
  { Mark: AmexMark, label: "American Express" },
  { Mark: DiscoverMark, label: "Discover" },
  { Mark: VisaMark, label: "Visa" },
  { Mark: MastercardMark, label: "Mastercard" },
] as const;

export const CardNetworkMarks: FC = () => (
  <span className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1">
    {CARD_NETWORKS.map(({ Mark, label }) => (
      <Mark key={label} label={label} />
    ))}
  </span>
);
