"use client";

import type { FC } from "react";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { SUPPORT_WHATSAPP_URL } from "@/lib/support-contact";

export const StaleResumeNotice: FC = () => {
  const t = useCustomerT();
  return (
    <div
      className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-16 text-center"
      data-testid="stale-resume-notice"
    >
      <h1 className="font-heading text-foreground text-lg font-semibold">
        {t("resume.continuesInLatestEmail")}
      </h1>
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
