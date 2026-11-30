import { readClarity } from "@/lib/analytics/clarity";

/** Tag the current apply screen so Clarity recordings can be filtered. No personal data. */
export const tagClarityApplyScreen = (screen: string): void => {
  const clarity = readClarity();
  if (!clarity) return;
  clarity("set", "apply_screen", screen);
};
