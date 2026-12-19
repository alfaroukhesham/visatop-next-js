"use client";

import type { FC } from "react";
import Link from "next/link";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { SUPPORT_WHATSAPP_URL } from "@/lib/support-contact";

export type TResumeLinkNoticeReason = "stale" | "paid" | "expired" | "missing" | "session";

interface IStaleResumeNoticeProps {
  reason?: TResumeLinkNoticeReason;
  /** Same-origin path used as the sign-in callback. Never an application payload. */
  returnPath?: string;
}

const resumeLinkClass =
  "text-link text-sm font-semibold [@media(max-width:1024px)]:inline-flex [@media(max-width:1024px)]:min-h-11 [@media(max-width:1024px)]:items-center";

const titleKey = (reason: TResumeLinkNoticeReason): string => {
  if (reason === "paid") return "resume.alreadyPaid";
  if (reason === "expired") return "resume.linkExpired";
  if (reason === "missing") return "resume.applicationMissing";
  if (reason === "session") return "resume.sessionTitle";
  return "resume.continuesInLatestEmail";
};

const signInHref = (returnPath?: string): string =>
  returnPath ? `/sign-in?callbackUrl=${encodeURIComponent(returnPath)}` : "/sign-in";

export const StaleResumeNotice: FC<IStaleResumeNoticeProps> = ({ reason = "stale", returnPath }) => {
  const t = useCustomerT();
  const showResumeActions = reason === "stale" || reason === "session";
  return (
    <div
      className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-16 text-center"
      data-testid="stale-resume-notice"
      data-reason={reason}
    >
      <h1 className="font-heading text-foreground text-lg font-semibold">{t(titleKey(reason))}</h1>
      {reason === "session" ? (
        <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">{t("resume.sessionBody")}</p>
      ) : null}
      {reason === "paid" ? (
        <Link href="/apply/track" className={resumeLinkClass}>
          {t("resume.viewStatus")}
        </Link>
      ) : null}
      {showResumeActions ? (
        <Link href="/apply/track" className={resumeLinkClass} data-testid="stale-resume-track">
          {t("resume.invalidLinkCta")}
        </Link>
      ) : null}
      {showResumeActions ? (
        <Link href={signInHref(returnPath)} className={resumeLinkClass} data-testid="stale-resume-sign-in">
          {t("auth.signIn.signInButton")}
        </Link>
      ) : null}
      {reason === "expired" || reason === "missing" ? (
        <Link href="/apply" className={resumeLinkClass}>
          {t("resume.startAgain")}
        </Link>
      ) : null}
      {reason === "expired" ? (
        <Link href="/apply/track" className={resumeLinkClass}>
          {t("resume.requestNewLink")}
        </Link>
      ) : null}
      <a
        href={SUPPORT_WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="bg-secondary text-secondary-foreground inline-flex min-h-11 items-center justify-center rounded-[5px] px-4 text-sm font-semibold"
        data-testid="stale-resume-whatsapp"
      >
        {t("common.whatsappSupport")}
      </a>
    </div>
  );
};
