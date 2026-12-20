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

const DISCOVER_WORDMARK =
  "M4.2 11.15H2.25L3.1 5.98H4.87Q5.65 5.98 6.17 6.29Q6.7 6.61 6.92 7.18Q7.14 7.76 7.01 8.57Q6.81 9.78 6.09 10.47Q5.38 11.15 4.2 11.15ZM3.46 10.24H4.16Q4.91 10.24 5.36 9.83Q5.81 9.43 5.96 8.56Q6.1 7.7 5.79 7.3Q5.48 6.9 4.74 6.9H4.01ZM8.77 5.98 7.91 11.15H6.86L7.71 5.98ZM10.6 11.23Q9.98 11.23 9.54 11.04Q9.09 10.84 8.88 10.47Q8.67 10.1 8.74 9.55H9.77Q9.73 9.94 9.99 10.14Q10.24 10.33 10.67 10.33Q11.09 10.33 11.38 10.15Q11.67 9.97 11.72 9.67Q11.76 9.41 11.55 9.27Q11.34 9.12 10.94 9.02L10.39 8.88Q9.78 8.72 9.45 8.39Q9.13 8.05 9.22 7.48Q9.3 7.01 9.59 6.66Q9.88 6.31 10.34 6.11Q10.79 5.92 11.35 5.92Q11.92 5.92 12.33 6.11Q12.75 6.31 12.94 6.65Q13.14 7 13.08 7.46H12.06Q12.08 7.15 11.87 6.98Q11.66 6.81 11.27 6.81Q10.86 6.81 10.61 6.97Q10.36 7.14 10.32 7.4Q10.28 7.59 10.38 7.72Q10.47 7.84 10.65 7.92Q10.82 8 11.04 8.05L11.48 8.17Q11.9 8.27 12.22 8.46Q12.54 8.64 12.7 8.94Q12.85 9.24 12.78 9.68Q12.66 10.38 12.1 10.81Q11.54 11.23 10.6 11.23ZM15.14 11.22Q14.52 11.22 14.06 10.97Q13.59 10.72 13.34 10.25Q13.08 9.78 13.08 9.11Q13.08 8.48 13.28 7.91Q13.47 7.33 13.84 6.88Q14.21 6.44 14.73 6.18Q15.26 5.92 15.9 5.92Q16.5 5.92 16.95 6.13Q17.4 6.35 17.65 6.75Q17.9 7.16 17.88 7.75H16.81Q16.81 7.33 16.56 7.09Q16.31 6.85 15.88 6.85Q15.46 6.85 15.13 7.05Q14.81 7.25 14.59 7.58Q14.37 7.91 14.26 8.31Q14.14 8.7 14.14 9.1Q14.14 9.69 14.43 9.98Q14.71 10.28 15.2 10.28Q15.66 10.28 16.03 10.04Q16.4 9.8 16.54 9.38H17.61Q17.47 9.86 17.13 10.28Q16.79 10.7 16.28 10.96Q15.77 11.22 15.14 11.22ZM19.87 11.22Q19.26 11.22 18.8 10.97Q18.33 10.72 18.07 10.25Q17.81 9.78 17.81 9.11Q17.81 8.47 18 7.9Q18.2 7.33 18.57 6.88Q18.95 6.43 19.47 6.17Q19.99 5.92 20.64 5.92Q21.25 5.92 21.72 6.16Q22.18 6.41 22.45 6.88Q22.71 7.35 22.71 8.03Q22.71 8.66 22.51 9.24Q22.31 9.81 21.94 10.26Q21.57 10.7 21.05 10.96Q20.52 11.22 19.87 11.22ZM19.92 10.28Q20.35 10.28 20.67 10.08Q20.99 9.88 21.21 9.55Q21.42 9.22 21.53 8.82Q21.64 8.43 21.64 8.03Q21.64 7.45 21.36 7.15Q21.08 6.85 20.6 6.85Q20.17 6.85 19.85 7.05Q19.52 7.25 19.31 7.58Q19.09 7.91 18.98 8.31Q18.87 8.71 18.87 9.1Q18.87 9.68 19.15 9.98Q19.43 10.28 19.92 10.28ZM24 11.15 23.04 5.98H24.22L24.63 8.48Q24.69 8.89 24.74 9.33Q24.79 9.78 24.84 10.3Q25.05 9.78 25.25 9.33Q25.44 8.87 25.63 8.48L26.84 5.98H28L25.38 11.15ZM27.26 11.15 28.11 5.98H31.57L31.42 6.86H29.02L28.82 8.11H31.04L30.89 8.97H28.67L28.46 10.27H30.87L30.72 11.15ZM31.17 11.15 32.03 5.98H34.04Q34.93 5.98 35.33 6.45Q35.74 6.91 35.61 7.67Q35.52 8.19 35.22 8.57Q34.93 8.95 34.45 9.14L35.22 11.15H34.05L33.37 9.31H32.53L32.23 11.15ZM32.68 8.45H33.44Q34.39 8.45 34.52 7.67Q34.65 6.86 33.7 6.86H32.94Z";

/** Discover wordmark and orange circle. Letters are paths, not a text label. */
export const DiscoverMark: FC<IPaymentMarkProps> = ({ label }) => (
  <svg viewBox="0 0 48 16" className={`${frame} w-11`} role="img" aria-label={label}>
    <rect width="48" height="16" rx="2" fill="#fff" stroke="#E5E7EB" />
    <path fill="#FF6000" d={DISCOVER_WORDMARK} />
    <circle cx="42" cy="8" r="5.2" fill="#FF6000" />
    <path fill="#fff" d="M42 4.2a3.8 3.8 0 0 1 2.5 6.5 5.2 5.2 0 0 0 0-6.5 3.8 3.8 0 0 1-2.5 0Z" opacity="0.55" />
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
  <span className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-0.5 min-[401px]:gap-1">
    {CARD_NETWORKS.map(({ Mark, label }) => (
      <Mark key={label} label={label} />
    ))}
  </span>
);
