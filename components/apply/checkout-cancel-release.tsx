"use client";

import { useEffect, type FC } from "react";
import { apiHref } from "@/lib/app-href";
import { fetchApiEnvelope } from "@/lib/portal/fetch-envelope";

interface ICheckoutCancelReleaseProps {
  applicationId: string;
}

/** Ziina sends cancel and failure returns here. Drop the open session before the customer pays again. */
export const CheckoutCancelRelease: FC<ICheckoutCancelReleaseProps> = ({ applicationId }) => {
  useEffect(() => {
    void fetchApiEnvelope(apiHref(`/applications/${encodeURIComponent(applicationId)}/checkout-cancel`), {
      method: "POST",
    });
  }, [applicationId]);
  return null;
};
