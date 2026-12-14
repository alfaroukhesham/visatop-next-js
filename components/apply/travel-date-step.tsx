"use client";

import { useId, useState, type FC } from "react";
import { AlertCircle } from "lucide-react";
import { ClientButton } from "@/components/client/client-button";
import { ApplyCompactStickySlot } from "@/components/apply/apply-compact-sticky-slot";
import {
  APPLY_PRIMARY_CTA_CLASS,
  APPLY_PRIMARY_CTA_ROW_CLASS,
  APPLY_PROGRAMMATIC_HEADING_CLASS,
  APPLY_STEP_PREVIOUS_CLASS,
} from "@/components/apply/apply-primary-cta";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { InlineMonthCalendar } from "@/components/apply/inline-month-calendar";
import { validateTravelDate } from "@/lib/checkout-extras/dubai-calendar";
import { formatArrivalDate, travelDateErrorKey } from "@/lib/apply/checkout-extras-ui";

interface ITravelDateStepProps {
  value: string;
  onChange: (value: string) => void;
  todayUae: string;
  maxTravelDate: string;
  onContinue: () => void;
  onSkip: () => void;
  readOnly?: boolean;
}

export const TravelDateStep: FC<ITravelDateStepProps> = ({
  value,
  onChange,
  todayUae,
  maxTravelDate,
  onContinue,
  onSkip,
  readOnly = false,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const errorId = useId();
  const [error, setError] = useState<string | null>(null);
  const [focusToken, setFocusToken] = useState(0);

  const pickDate = (next: string) => {
    onChange(next);
    const validated = validateTravelDate(next, { required: false, todayUae, maxTravelDate });
    setError(
      validated.ok
        ? null
        : t(travelDateErrorKey(validated.code), {
            maxDate: formatArrivalDate(maxTravelDate, locale),
          }),
    );
  };

  const continueWithDate = () => {
    const validated = validateTravelDate(value.trim() ? value : null, {
      required: false,
      todayUae,
      maxTravelDate,
    });
    if (!validated.ok) {
      setError(
        t(travelDateErrorKey(validated.code), {
          maxDate: formatArrivalDate(maxTravelDate, locale),
        }),
      );
      setFocusToken((token) => token + 1);
      return;
    }
    if (!validated.date) {
      onSkip();
      return;
    }
    setError(null);
    onContinue();
  };

  return (
    <div className="space-y-4" data-travel-date-step="">
      <div className="mx-auto max-w-2xl">
        <h3 tabIndex={-1} className={`font-heading text-foreground text-center text-2xl font-semibold tracking-tight sm:text-3xl ${APPLY_PROGRAMMATIC_HEADING_CLASS}`}>
          {t("start.travelDate.label")}
        </h3>
      </div>
      <InlineMonthCalendar
        value={value}
        onChange={pickDate}
        todayUae={todayUae}
        maxTravelDate={maxTravelDate}
        readOnly={readOnly}
        describedBy={error ? errorId : undefined}
        focusToken={focusToken}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-foreground mx-auto flex max-w-lg items-start gap-2 text-sm">
          <AlertCircle className="text-destructive mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      ) : null}
      <ApplyCompactStickySlot
        inline={
          <div className={APPLY_PRIMARY_CTA_ROW_CLASS}>
            <ClientButton type="button" brand="white" className={APPLY_STEP_PREVIOUS_CLASS} onClick={onSkip}>
              {t("start.travelDate.notSure")}
            </ClientButton>
            <ClientButton type="button" brand="cta" className={APPLY_PRIMARY_CTA_CLASS} onClick={continueWithDate}>
              {t("start.travelDate.seeVisas")}
            </ClientButton>
          </div>
        }
        sticky={
          <div className={APPLY_PRIMARY_CTA_ROW_CLASS}>
            <ClientButton type="button" brand="white" className={APPLY_STEP_PREVIOUS_CLASS} onClick={onSkip}>
              {t("start.travelDate.notSure")}
            </ClientButton>
            <ClientButton type="button" brand="cta" className={APPLY_PRIMARY_CTA_CLASS} onClick={continueWithDate}>
              {t("start.travelDate.seeVisas")}
            </ClientButton>
          </div>
        }
      />
    </div>
  );
};
