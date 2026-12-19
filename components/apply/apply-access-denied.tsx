import type { FC } from "react";
import { StaleResumeNotice } from "@/components/apply/stale-resume-notice";

interface IApplyAccessDeniedProps {
  returnPath: string;
}

/** Same-origin application paths only. Anything else falls back to track. */
export const safeApplicationReturnPath = (returnPath: string): string => {
  if (
    !returnPath.startsWith("/apply/applications/") ||
    returnPath.startsWith("//") ||
    returnPath.includes("://") ||
    returnPath.includes("\\") ||
    returnPath.includes("\n") ||
    returnPath.includes("\r")
  ) {
    return "/apply/track";
  }
  return returnPath;
};

/** One recovery screen for every id the caller cannot open. */
export const ApplyAccessDenied: FC<IApplyAccessDeniedProps> = ({ returnPath }) => (
  <StaleResumeNotice reason="session" returnPath={safeApplicationReturnPath(returnPath)} />
);
