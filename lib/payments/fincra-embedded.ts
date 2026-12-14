const FINCRA_CHECKOUT_HOST = "checkout.fincra.com";
const FINCRA_SANDBOX_CHECKOUT_HOST = "sandbox-checkout.fincra.com";

const isFincraCheckoutHostname = (hostname: string): boolean => {
  const host = hostname.trim().toLowerCase();
  if (host === FINCRA_CHECKOUT_HOST) return true;
  return process.env.NODE_ENV !== "production" && host === FINCRA_SANDBOX_CHECKOUT_HOST;
};

export const isTrustedFincraCheckoutUrl = (raw: string): boolean => {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && isFincraCheckoutHostname(url.hostname);
  } catch {
    return false;
  }
};

export const fincraCheckoutUrlFromPayCode = (payCode: string): string => {
  const code = payCode.trim();
  return `https://checkout.fincra.com/pay/${encodeURIComponent(code)}`;
};
