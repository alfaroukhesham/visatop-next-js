"use client";

import { useEffect, useRef, type FC } from "react";
import { clarityApplicationPayloadKey, readClarity, tagClarityApplication } from "@/lib/analytics/clarity";

interface IClarityApplicationTrackerProps {
  applicationId: string;
  paymentStatus?: string | null;
  nationalityCode?: string | null;
  currency?: string | null;
}

/** Tags the current Clarity session once an application id is known. Renders nothing. */
export const ClarityApplicationTracker: FC<IClarityApplicationTrackerProps> = (props) => {
  const { applicationId, paymentStatus, nationalityCode, currency } = props;
  const lastPayload = useRef<string | null>(null);

  useEffect(() => {
    const context = { applicationId, paymentStatus, nationalityCode, currency };
    const payloadKey = clarityApplicationPayloadKey(context);
    if (!payloadKey || lastPayload.current === payloadKey || !readClarity()) return;
    lastPayload.current = payloadKey;
    tagClarityApplication(context);
  }, [applicationId, paymentStatus, nationalityCode, currency]);

  return null;
};
