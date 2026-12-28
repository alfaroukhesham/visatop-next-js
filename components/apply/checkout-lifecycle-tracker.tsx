"use client";

import { useEffect, type FC } from "react";
import {
  beginCheckoutLifecycle,
  resumeCheckoutLifecycleAfterBfcache,
  sendCheckoutExit,
  sendCheckoutHiddenOrReturned,
} from "@/lib/analytics/checkout-lifecycle-client";

interface ICheckoutLifecycleTrackerProps {
  applicationId: string;
}

export const CheckoutLifecycleTracker: FC<ICheckoutLifecycleTrackerProps> = ({ applicationId }) => {
  useEffect(() => {
    beginCheckoutLifecycle();

    const onVisibility = () => {
      sendCheckoutHiddenOrReturned(applicationId, document.visibilityState === "hidden");
    };
    const onPageHide = (event: PageTransitionEvent) => {
      sendCheckoutExit(applicationId, { persisted: event.persisted, reason: "pagehide" });
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) resumeCheckoutLifecycleAfterBfcache();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      sendCheckoutExit(applicationId, { persisted: false, reason: "route_change" });
    };
  }, [applicationId]);

  return null;
};
