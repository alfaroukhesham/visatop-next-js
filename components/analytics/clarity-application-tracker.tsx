"use client";

import { useEffect, type FC } from "react";
import { tagClarityApplication } from "@/lib/analytics/clarity";

interface IClarityApplicationTrackerProps {
  applicationId: string;
  paymentStatus?: string | null;
  nationalityCode?: string | null;
  currency?: string | null;
}

/** Tags the current Clarity session once an application id is known. Renders nothing. */
export const ClarityApplicationTracker: FC<IClarityApplicationTrackerProps> = (props) => {
  const { applicationId, paymentStatus, nationalityCode, currency } = props;

  useEffect(() => {
    tagClarityApplication({
      applicationId,
      paymentStatus,
      nationalityCode,
      currency,
    });
  }, [applicationId, paymentStatus, nationalityCode, currency]);

  return null;
};
