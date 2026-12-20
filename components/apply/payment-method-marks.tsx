import type { FC } from "react";

interface IPaymentMarkProps {
  label: string;
}

const frame = "inline-flex h-5 shrink-0 items-center";

export const VisaMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 48 16" className={`${frame} w-8`} role="img" aria-label={label}>
    <rect width="48" height="16" rx="2" fill="#1A1F71" />
    <text x="24" y="11.5" textAnchor="middle" fill="#fff" fontSize="8" fontFamily="Arial, sans-serif" fontWeight="700">
      VISA
    </text>
  </svg>
);

export const MastercardMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 32 20" className={`${frame} w-7`} role="img" aria-label={label}>
    <rect width="32" height="20" rx="2" fill="#fff" />
    <circle cx="13" cy="10" r="6" fill="#EB001B" />
    <circle cx="19" cy="10" r="6" fill="#F79E1B" />
    <path d="M16 5.2a6 6 0 0 1 0 9.6 6 6 0 0 1 0-9.6z" fill="#FF5F00" />
  </svg>
);

export const AmexMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 40 16" className={`${frame} w-8`} role="img" aria-label={label}>
    <rect width="40" height="16" rx="2" fill="#2E77BC" />
    <text x="20" y="11.5" textAnchor="middle" fill="#fff" fontSize="7" fontFamily="Arial, sans-serif" fontWeight="700">
      AMEX
    </text>
  </svg>
);

export const DiscoverMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 40 16" className={`${frame} w-8`} role="img" aria-label={label}>
    <rect width="40" height="16" rx="2" fill="#fff" stroke="#E5E7EB" />
    <circle cx="30" cy="8" r="5" fill="#F76B1C" />
    <text x="12" y="11" textAnchor="middle" fill="#111" fontSize="6" fontFamily="Arial, sans-serif" fontWeight="700">
      DISC
    </text>
  </svg>
);

export const ApplePayMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 48 18" className={`${frame} w-10`} role="img" aria-label={label}>
    <rect width="48" height="18" rx="3" fill="#000" />
    <path
      fill="#fff"
      d="M12.2 6.2c.4-.5.7-1.2.6-1.9-.6 0-1.3.4-1.7.9-.4.4-.7 1.1-.6 1.8.7.1 1.3-.3 1.7-.8zm.6 1c-.9-.1-1.7.5-2.1.5s-1.1-.5-1.9-.5c-.9 0-1.8.6-2.3 1.4-1 1.7-.3 4.2.7 5.6.5.7 1.1 1.4 1.8 1.4.7 0 1-.5 1.9-.5s1.1.5 1.9.5 1.3-.7 1.8-1.4c.6-.8.8-1.6.8-1.6s-1.6-.6-1.6-2.4c0-1.5 1.2-2.2 1.3-2.3-.7-1.1-1.8-1.2-2.2-1.2z"
    />
    <text x="30" y="12.5" textAnchor="middle" fill="#fff" fontSize="7" fontFamily="Arial, sans-serif" fontWeight="600">
      Pay
    </text>
  </svg>
);

export const GooglePayMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 48 18" className={`${frame} w-10`} role="img" aria-label={label}>
    <rect width="48" height="18" rx="3" fill="#fff" stroke="#DADCE0" />
    <path fill="#4285F4" d="M14.2 9.2v-.6h3.4c0 .2.1.5.1.8 0 1-.3 2.2-1.1 2.9-.7.7-1.6 1.1-2.7 1.1-2.1 0-3.9-1.7-3.9-3.9s1.7-3.9 3.9-3.9c1.1 0 1.9.4 2.6 1.1l-.5.5c-.5-.5-1.2-.9-2.1-.9-1.7 0-3.1 1.4-3.1 3.2s1.4 3.2 3.1 3.2c1.1 0 1.8-.4 2.3-1 0-.1.1-.2.1-.3H14.2z" />
    <text x="31" y="12.2" textAnchor="middle" fill="#3C4043" fontSize="7" fontFamily="Arial, sans-serif" fontWeight="600">
      Pay
    </text>
  </svg>
);

export const ZiinaMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 48 18" className={`${frame} w-10`} role="img" aria-label={label}>
    <rect width="48" height="18" rx="3" fill="#6D28D9" />
    <text x="24" y="12.5" textAnchor="middle" fill="#fff" fontSize="8" fontFamily="Arial, sans-serif" fontWeight="700">
      Ziina
    </text>
  </svg>
);

const CARD_NETWORKS = [
  { Mark: AmexMark, label: "American Express" },
  { Mark: DiscoverMark, label: "Discover" },
  { Mark: VisaMark, label: "Visa" },
  { Mark: MastercardMark, label: "Mastercard" },
] as const;

export const CardNetworkMarks: FC = () => (
  <span className="flex max-w-full flex-wrap items-center justify-end gap-1">
    {CARD_NETWORKS.map(({ Mark, label }) => (
      <Mark key={label} label={label} />
    ))}
  </span>
);
