"use client";

import type { FC } from "react";
import Link from "next/link";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { SUPPORT_WHATSAPP_URL } from "@/lib/support-contact";

export type TResumeLinkNoticeReason = "stale" | "paid" | "expired" | "missing";

interface IStaleResumeNoticeProps {
  reason?: TResumeLinkNoticeReason;
}

const resumeLinkClass =
  "text-link text-sm font-semibold [@media(max-width:1024px)]:inline-flex [@media(max-width:1024px)]:min-h-11 [@media(max-width:1024px)]:items-center";

const titleKey = (reason: TResumeLinkNoticeReason): string => {
  if (reason === "paid") return "resume.alreadyPaid";
  if (reason === "expired") return "resume.linkExpired";
  if (reason === "missing") return "resume.applicationMissing";
  return "resume.continuesInLatestEmail";
};

export const StaleResumeNotice: FC<IStaleResumeNoticeProps> = ({ reason = "stale" }) => {
  const t = useCustomerT();
  return (
    <div
      className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-16 text-center"
      data-testid="stale-resume-notice"
      data-reason={reason}
    >
      <h1 className="font-heading text-foreground text-lg font-semibold">{t(titleKey(reason))}</h1>
      {reason === "paid" ? (
        <Link href="/apply/track" className={resumeLinkClass}>
          {t("resume.viewStatus")}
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
