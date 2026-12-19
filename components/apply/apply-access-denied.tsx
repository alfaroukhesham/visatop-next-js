import type { FC } from "react";
import { notFound, redirect } from "next/navigation";
import { StaleResumeNotice } from "@/components/apply/stale-resume-notice";
import type { TApplyPageAccess } from "@/lib/applications/apply-page-access";

type TDeniedApplyAccess = Exclude<TApplyPageAccess, { kind: "granted" }>;

interface IApplyAccessDeniedProps {
  access: TDeniedApplyAccess;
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

export const ApplyAccessDenied: FC<IApplyAccessDeniedProps> = ({ access, returnPath }) => {
  if (access.kind === "not_found") notFound();
  const callback = safeApplicationReturnPath(returnPath);
  if (access.kind === "sign_in") {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent(callback)}`);
  }
  return (
    <StaleResumeNotice
      reason={access.kind === "recover" ? "session" : "stale"}
      returnPath={callback}
    />
  );
};
