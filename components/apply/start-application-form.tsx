"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FC,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  ClientServiceCardsSkeleton,
  ClientStartStepSkeleton,
} from "@/components/client/client-loading";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { ClientButton, ClientButtonLink } from "@/components/client/client-button";
import {
  APPLY_PRIMARY_CTA_CLASS,
  APPLY_PRIMARY_CTA_ROW_CLASS,
  APPLY_PROGRAMMATIC_HEADING_CLASS,
  APPLY_STEP_PREVIOUS_CLASS,
} from "@/components/apply/apply-primary-cta";
import { customerFacingServiceName } from "@/lib/apply/customer-service-name";
import { mixedVisaGroups, parseVisaAmountMinor, type TVisaRecapItem } from "@/lib/apply/visa-recap-lines";
import { ClientField } from "@/components/client/client-field";
import { ClientInput } from "@/components/client/client-input";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { convertMinorBetweenUsdAed, parsePublicDisplayFxAedPerUsd } from "@/lib/catalog/display-price";
import {
  pickDefaultCatalogCurrency,
  type TVisibleCatalogCurrency,
} from "@/lib/catalog/local-currency";
import { isUsdAedCurrency } from "@/lib/pricing/catalog-currency";
import { fetchApiEnvelope } from "@/lib/portal/fetch-envelope";
import { apiHref } from "@/lib/app-href";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { tagClarityApplication } from "@/lib/analytics/clarity";
import { trackEventOnce } from "@/lib/analytics/gtag-client";
import { useOnBfcacheRestore } from "@/lib/client/use-on-bfcache-restore";
import { useClientAuthStore } from "@/lib/stores/client-auth-store";
import { nationalityDisplayName } from "@/lib/apply/display-names";
import { DEFAULT_APPLY_PRICE_BADGES, DEFAULT_PARTY_ENABLED, DEFAULT_PARTY_MAX_TRAVELERS, type TApplyPriceBadges } from "@/lib/apply/apply-config";
import {
  matchingFastTrackSumMinor,
  preApplicationCheckoutTotalMinor,
} from "@/lib/pricing/pre-application-speed-quote";
import { assertTravelersReady, canAddTraveler, resolvePartyTravelerServiceId, type TPartyTravelerDraft } from "@/lib/apply/party-travelers";
import { filterGuidedServices, filterPartyVisaOptions, stayOptionsForChooser, needsEntryQuestion, needsKindQuestion, kindOptionsForStay, type TChooserPhase } from "@/lib/apply/guided-visa-filter";
import type { TStayBucket, TTravelerKind } from "@/lib/catalog/guided-choice";
import { AllInPriceBadges } from "@/components/apply/all-in-price-badges";
import { ApplyStepsRail } from "@/components/apply/apply-steps-rail";
import {
  reloadQuoteAfterFailedSpeedPatch,
  speedCommitFromPatch,
  tripListCheckoutMinor,
  tripSpeedErrorMessage,
} from "@/lib/apply/trip-list-checkout";
import { GuidedVisaChooser, type IService } from "@/components/apply/guided-visa-chooser";
import {
  clearChooserDraft,
  consumeChooserFreshStart,
  peekChooserFreshStart,
  readChooserDraft,
  shouldRestoreChooserDraft,
  writeChooserDraft,
} from "@/lib/apply/chooser-draft-storage";
import { cn } from "@/lib/utils";
import { ProcessingSpeedLine } from "@/components/apply/processing-speed-line";
import { VisaSpeedChoice } from "@/components/apply/visa-speed-choice";
import { validateTravelDate } from "@/lib/checkout-extras/dubai-calendar";
import {
  calendarDaysBetween,
  formatArrivalDate,
  formatMinorAmount,
  groupedExtraLines,
  pluralMessage,
  reasonFromErrorDetails,
  relativeArrivalLabel,
  speedUi,
  travelDateErrorKey,
  tripFailureMessageKey,
  type TClientQuotePreview,
  type TTravelWindow,
} from "@/lib/apply/checkout-extras-ui";
import { insuranceStepOffered } from "@/lib/checkout-extras/party-insurance";
import { editTripReturnHrefs } from "@/lib/apply/edit-trip-return";

type Nationality = { code: string; name: string };
type Service = IService;

type DisplayCurrency = string;

const formatDisplayMinor = (
  minor: string | null,
  currency: string | null,
  locale: string,
): string | null => {
  if (minor === null || currency === null) return null;
  const n = Number(minor);
  if (!Number.isFinite(n)) return null;
  const text = formatMinorAmount(minor, currency, locale, "code");
  return text || null;
};

const formatPriceForDisplay = (
  s: Service,
  tab: DisplayCurrency,
  locale: string,
): { text: string; isEstimate: boolean } | null => {
  const minorStr = s.displayPriceMinor;
  const cur = s.currency;
  if (minorStr === null || cur === null) return null;
  const n = Number(minorStr);
  if (!Number.isFinite(n)) return null;
  const minor = BigInt(Math.trunc(n));
  if (cur === tab) {
    const text = formatDisplayMinor(minorStr, cur, locale);
    return text ? { text, isEstimate: false } : null;
  }
  if (!isUsdAedCurrency(cur) || !isUsdAedCurrency(tab)) return null;
  const fx = parsePublicDisplayFxAedPerUsd();
  if (!fx) return null;
  const converted = convertMinorBetweenUsdAed(minor, cur, tab, fx);
  if (!converted) return null;
  const text = formatDisplayMinor(converted.toString(), tab, locale);
  return text ? { text, isEstimate: true } : null;
};

const toDisplayMinor = (s: Service, tab: DisplayCurrency): number | null => {
  const minorStr = s.displayPriceMinor;
  const cur = s.currency;
  if (minorStr === null || cur === null) return null;
  const n = Number(minorStr);
  if (!Number.isFinite(n)) return null;
  const minor = BigInt(Math.trunc(n));
  if (cur === tab) return Number(minor);
  if (!isUsdAedCurrency(cur) || !isUsdAedCurrency(tab)) return null;
  const fx = parsePublicDisplayFxAedPerUsd();
  if (!fx) return null;
  const converted = convertMinorBetweenUsdAed(minor, cur, tab, fx);
  if (converted === null) return null;
  return Number(converted);
}

interface ISummaryPriceLine {
  key: string;
  label: string;
  count: number;
  amount: string;
}

const SummaryPriceLines: FC<{
  lines: readonly ISummaryPriceLine[];
  className?: string;
  testId?: string;
}> = ({
  lines,
  className,
  testId,
}) => {
  if (lines.length === 0) return null;
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1.5 text-sm font-normal",
        className,
      )}
      data-testid={testId}
    >
      {lines.map((line) => (
        <div key={line.key} className="contents">
          <p className="text-foreground min-w-0">
            {line.label}{"\u00a0"}
            <span className="text-muted-foreground whitespace-nowrap">
              {"\u00d7\u00a0"}
              {line.count}
            </span>
          </p>
          <p className="text-foreground text-end tabular-nums">
            <bdi>{line.amount}</bdi>
          </p>
        </div>
      ))}
    </div>
  );
};

interface ISelectedVisaSummaryProps {
  service: Service;
  answers: { stay: TStayBucket | null; entry: "single" | "multiple"; kind: TTravelerKind };
  travelerCount: number;
  totalText: string | null;
  price: { text: string; isEstimate: boolean } | null;
  badges: TApplyPriceBadges;
  priceLines?: ISummaryPriceLine[];
  mixedVisaLines?: readonly ISummaryPriceLine[];
}

export const SelectedVisaSummary: FC<ISelectedVisaSummaryProps> = ({
  service,
  answers,
  travelerCount,
  totalText,
  price,
  badges,
  priceLines = [],
  mixedVisaLines = [],
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const visasDiffer = mixedVisaLines.length > 1;
  const visaName = customerFacingServiceName(service.name, locale, t, {
    durationDays: service.durationDays,
    entries: service.entries,
    travelerKind: service.travelerKind,
  });
  return (
    <aside className="border-secondary/25 bg-card h-fit min-w-0 space-y-4 rounded-2xl border p-4 shadow-[0_12px_30px_rgba(1,32,49,0.08)]">
      <div className="min-w-0">
        <p className="text-secondary text-[10px] font-bold uppercase tracking-[0.2em]">{t("start.yourVisaEyebrow")}</p>
        {visasDiffer ? (
          <SummaryPriceLines lines={mixedVisaLines} className="mt-1" testId="mixed-visa-line" />
        ) : (
          <h2 className="font-heading text-foreground mt-1 min-w-0 break-words text-pretty text-lg font-bold leading-snug">
            <bdi className="break-words" title={visaName}>
              {visaName}
            </bdi>
          </h2>
        )}
      </div>
      <dl className="text-muted-foreground space-y-1.5 text-xs">
        {!visasDiffer && service.durationDays != null ? (
          <div className="flex justify-between gap-3">
            <dt>{t("start.stayLabel")}</dt>
            <dd className="text-foreground font-semibold">{t("start.stayDays", { count: service.durationDays })}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3">
          <dt>{t("start.travelersLabel")}</dt>
          <dd className="text-foreground font-semibold">{travelerCount}</dd>
        </div>
        {!visasDiffer ? (
          <div className="flex justify-between gap-3">
            <dt>{t("start.entryLabel")}</dt>
            <dd className="text-foreground font-semibold">
              {answers.entry === "multiple" ? t("start.entryMultiple") : t("start.entrySingle")}
            </dd>
          </div>
        ) : null}
        {!visasDiffer && answers.kind === "child" ? (
          <div className="flex justify-between gap-3">
            <dt>{t("start.travellerLabel")}</dt>
            <dd className="text-foreground font-semibold">{t("start.travellerChild")}</dd>
          </div>
        ) : null}
      </dl>
      <SummaryPriceLines lines={priceLines} className="border-border hidden border-t pt-3 lg:grid" />
      <div className="border-border hidden grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-t pt-3 text-sm lg:grid">
        <p className="text-foreground font-bold">{t("start.totalLabel")}</p>
        <p className="text-foreground text-end text-base font-bold tabular-nums">
          {totalText ?? price?.text ?? t("start.atCheckout")}
        </p>
        {price?.isEstimate ? (
          <p className="text-muted-foreground col-span-2 text-[10px]">{t("start.estimatedTotal")}</p>
        ) : null}
      </div>
      <AllInPriceBadges badges={badges} />
    </aside>
  );
};

interface IChooserCardHeaderProps {
  nationalityName: string;
}

const ChooserCardHeader: FC<IChooserCardHeaderProps> = ({ nationalityName }) => {
  const t = useCustomerT();
  return (
    <header className="min-w-0 space-y-1">
      <h1
        tabIndex={-1}
        className={`font-heading text-foreground text-xl! font-semibold leading-snug tracking-tight md:text-[1.75rem]! ${APPLY_PROGRAMMATIC_HEADING_CLASS}`}
      >
        {t("start.chooseVisaTitle")}
      </h1>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("start.passportLabel")} <span className="text-foreground font-semibold">{nationalityName}</span>
      </p>
    </header>
  );
};

interface IEditTripSummaryProps {
  visaNames: string[];
  fallbackName: string | null;
  travellerCount: number;
  travelDate: string;
  speed: "standard" | "fast_track";
  totalText: string | null;
  priceLines?: readonly ISummaryPriceLine[];
  mixedVisaLines?: readonly ISummaryPriceLine[];
  returnHref: string;
  previousHref: string | null;
}

const EditTripSummary: FC<IEditTripSummaryProps> = ({
  visaNames,
  fallbackName,
  travellerCount,
  travelDate,
  speed,
  totalText,
  priceLines = [],
  mixedVisaLines = [],
  returnHref,
  previousHref,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  const names = visaNames.length > 0 ? visaNames : fallbackName ? [fallbackName] : [];
  const visaLabels = [
    ...new Set(names.map((name) => customerFacingServiceName(name, locale, t)).filter(Boolean)),
  ];
  const visaLabel = visaLabels.join(", ");
  const dateLabel = travelDate.trim() ? formatArrivalDate(travelDate.trim(), locale) : t("extras.notSet");
  const router = useRouter();

  return (
    <section aria-labelledby="edit-trip-title" className="border-border bg-card space-y-4 rounded-2xl border p-4 sm:p-5">
      <h2
        id="edit-trip-title"
        ref={headingRef}
        tabIndex={-1}
        className={`font-heading text-foreground text-xl font-semibold ${APPLY_PROGRAMMATIC_HEADING_CLASS}`}
      >
        {t("start.editSummaryTitle")}
      </h2>
      <p className="text-muted-foreground text-sm">{t("start.editLocked")}</p>
      <dl className="space-y-2 text-sm">
        {mixedVisaLines.length > 1 ? (
          <SummaryPriceLines lines={mixedVisaLines} />
        ) : (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{t("extras.recap.visa")}</dt>
            <dd className="text-foreground min-w-0 break-words text-pretty text-end font-semibold">
              {visaLabel ? (
                <bdi className="break-words" title={visaLabel}>
                  {visaLabel}
                </bdi>
              ) : (
                t("start.loading")
              )}
            </dd>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">{t("start.travelersLabel")}</dt>
          <dd className="text-foreground font-semibold">{travellerCount}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">{t("extras.arrivalLabel")}</dt>
          <dd className="text-foreground text-end font-semibold">
            <bdi>{dateLabel}</bdi>
          </dd>
        </div>
      </dl>
      <ProcessingSpeedLine speed={speed} />
      <SummaryPriceLines lines={priceLines} className="lg:hidden" />
      {totalText ? (
        <div className="border-border flex items-baseline justify-between gap-3 border-t pt-3 lg:hidden">
          <p className="text-foreground text-sm font-semibold">{t("start.totalLabel")}</p>
          <p className="font-heading text-foreground text-xl font-bold tabular-nums">
            <bdi>{totalText}</bdi>
          </p>
        </div>
      ) : null}
      <div className="space-y-2">
        <div className={APPLY_PRIMARY_CTA_ROW_CLASS}>
          {previousHref ? (
            <ClientButton
              type="button"
              brand="white"
              className={APPLY_STEP_PREVIOUS_CLASS}
              onClick={() => router.push(previousHref)}
            >
              {t("start.previousButton")}
            </ClientButton>
          ) : null}
          <ClientButtonLink href={returnHref} brand="cta" className={APPLY_PRIMARY_CTA_CLASS}>
            {t("start.backToApplication")}
          </ClientButtonLink>
        </div>
        <div className="flex sm:justify-end">
          <Link href="/" className="text-secondary inline-flex min-h-11 items-center text-sm underline">
            {t("start.startNewApplication")}
          </Link>
        </div>
      </div>
    </section>
  );
};

interface IStartApplicationFormProps {
  /** Set on home; this page is only reachable as `/apply/start?nationality=XX`. */
  initialNationalityCode: string;
  nationalityName: string;
  /** Trip was opened from a flow that offers Extras, so the rail has 6 steps. */
  includeExtras?: boolean;
}

const EMPTY_ANSWERS = {
  stay: null,
  entry: "single" as const,
  kind: "adult" as const,
};

const pageWasReloaded = (): boolean => {
  if (typeof performance === "undefined" || typeof performance.getEntriesByType !== "function") return false;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "reload";
};

const bootChooserForm = (nationalityCode: string) => {
  const resume =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("resume") === "1";
  const restored = shouldRestoreChooserDraft({
    fresh: peekChooserFreshStart(),
    resume,
    reloaded: pageWasReloaded(),
  })
    ? readChooserDraft(nationalityCode)
    : null;
  if (!restored) clearChooserDraft(nationalityCode);
  const code = nationalityCode.trim().toUpperCase();
  return {
    nationality: code.length === 2 ? code : "",
    displayCurrency: restored?.displayCurrency ?? null,
    serviceId: restored?.serviceId ?? "",
    email: restored?.email ?? "",
    answers: restored
      ? { stay: restored.stay, entry: restored.entry, kind: restored.kind }
      : EMPTY_ANSWERS,
    additionalTravelers: restored?.additionalTravelers ?? [],
    chooserPhase: restored?.phase ?? ("stay" as TChooserPhase),
    travelDate: restored?.travelDate ?? "",
  };
};

const subscribeNoop = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

/** Avoid SSR/client mismatch: sessionStorage is only read after hydrate, as useState initializers. */
export const StartApplicationForm: FC<IStartApplicationFormProps> = (props) => {
  const isClient = useSyncExternalStore(subscribeNoop, clientSnapshot, serverSnapshot);
  if (!isClient) {
    return (
      <div className="space-y-6 pb-24" aria-busy="true">
        <ChooserCardHeader nationalityName={props.nationalityName} />
        <ClientStartStepSkeleton />
      </div>
    );
  }
  return <StartApplicationFormClient {...props} />;
};

const StartApplicationFormClient: FC<IStartApplicationFormProps> = ({
  initialNationalityCode,
  nationalityName,
  includeExtras = false,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const router = useRouter();
  const sessionEmail = useClientAuthStore((s) => s.session?.user?.email);
  const [boot] = useState(() => bootChooserForm(initialNationalityCode));
  useEffect(() => {
    consumeChooserFreshStart();
    const params = new URLSearchParams(window.location.search);
    const id = params.get("application")?.trim() ?? "";
    setEditingApplicationId(id || null);
    setExtrasFromQuery(params.get("extras") === "1");
    setTripFrom(params.get("from") ?? "");
  }, []);
  const [nationalities, setNationalities] = useState<Nationality[]>([]);
  const [nationality, setNationality] = useState(boot.nationality);
  const [services, setServices] = useState<Service[]>([]);
  const [serviceId, setServiceId] = useState(boot.serviceId);
  const [email, setEmail] = useState(boot.email);
  const [travelDate, setTravelDate] = useState(boot.travelDate);
  const [applyStep, setApplyStep] = useState<"visa" | "travellers" | "email">("visa");
  const [editingApplicationId, setEditingApplicationId] = useState<string | null>(() => {
    const id = new URLSearchParams(window.location.search).get("application")?.trim() ?? "";
    return id || null;
  });
  const [extrasFromQuery, setExtrasFromQuery] = useState(
    () => new URLSearchParams(window.location.search).get("extras") === "1",
  );
  const [tripFrom, setTripFrom] = useState(() =>
    typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("from") ?? ""),
  );
  const cameFromPayment = tripFrom === "payment";
  const [savedQuote, setSavedQuote] = useState<TClientQuotePreview | null>(null);
  const quoteEpoch = useRef(0);
  const [processingSpeed, setProcessingSpeed] = useState<"standard" | "fast_track">("standard");
  const [processingSpeedSource, setProcessingSpeedSource] = useState<"system" | "customer">("system");
  const [speedQuote, setSpeedQuote] = useState<{
    fastTrackAvailable: boolean;
    currency: string;
    travellerCount: number | null;
    fastTrack: { unitAmountMinor: string; sumAmountMinor: string | null } | null;
  } | null>(null);
  const [travelWindow, setTravelWindow] = useState<TTravelWindow | null>(null);
  const [travelWindowFailed, setTravelWindowFailed] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>(boot.displayCurrency ?? "");
  useEffect(() => {
    if (!editingApplicationId) return;
    tagClarityApplication({
      applicationId: editingApplicationId,
      nationalityCode: nationality,
      currency: displayCurrency,
    });
  }, [editingApplicationId, nationality, displayCurrency]);
  const [visibleCurrencies, setVisibleCurrencies] = useState<TVisibleCatalogCurrency[]>([]);
  const localPricedServiceIdsRef = useRef<string[]>([]);
  const currencyTouchedRef = useRef(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingServices, setLoadingServices] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catalogReloadEpoch, setCatalogReloadEpoch] = useState(0);
  const [badges, setBadges] = useState<TApplyPriceBadges>(DEFAULT_APPLY_PRICE_BADGES);
  const [partyEnabled, setPartyEnabled] = useState(DEFAULT_PARTY_ENABLED);
  const [partyMaxTravelers, setPartyMaxTravelers] = useState(DEFAULT_PARTY_MAX_TRAVELERS);
  const [answers, setAnswers] = useState(boot.answers);
  const [additionalTravelers, setAdditionalTravelers] = useState<TPartyTravelerDraft[]>(
    boot.additionalTravelers,
  );
  const [missingVisaKeys, setMissingVisaKeys] = useState<string[]>([]);
  const [chooserPhase, setChooserPhase] = useState<TChooserPhase>(boot.chooserPhase);
  const servicesRef = useRef<Service[]>([]);
  servicesRef.current = services;

  const reloadCatalog = useCallback(() => {
    setCatalogReloadEpoch((n) => n + 1);
  }, []);

  useOnBfcacheRestore(reloadCatalog);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetchApiEnvelope<{
          badges: TApplyPriceBadges;
          partyEnabled: boolean;
          partyMaxTravelers: number;
        }>(apiHref("/catalog/apply-config"));
        if (cancelled) return;
        if (res.ok) {
          setBadges(res.data.badges);
          setPartyEnabled(res.data.partyEnabled);
          setPartyMaxTravelers(res.data.partyMaxTravelers);
        }
      } catch {
        // keep defaults
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [catalogReloadEpoch]);

  useEffect(() => {
    const fromSession = sessionEmail?.trim();
    if (!fromSession) return;
    queueMicrotask(() => {
      setEmail((current) => (current.trim() ? current : fromSession));
    });
  }, [sessionEmail]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      void (async () => {
        setLoadingList(true);
        try {
          const res = await fetchApiEnvelope<{ nationalities: Nationality[] }>(
            apiHref("/catalog/nationalities"),
          );
          if (cancelled) return;
          if (!res.ok) {
            setError(res.error.message);
            setNationalities([]);
          } else {
            const list = res.data.nationalities;
            setNationalities(list);
            setError(null);
            const upper =
              initialNationalityCode && initialNationalityCode.length === 2
                ? initialNationalityCode.toUpperCase()
                : null;
            if (upper && list.some((n) => n.code === upper)) {
              setNationality(upper);
            }
          }
        } finally {
          if (!cancelled) setLoadingList(false);
        }
      })();
    });
    return () => {
      cancelled = true;
      setLoadingList(false);
    };
  }, [initialNationalityCode, catalogReloadEpoch]);

  const nationalityCode = initialNationalityCode.trim().toUpperCase();
  const nationalityUnavailable =
    !loadingList &&
    (nationalityCode.length !== 2 ||
      nationalities.length === 0 ||
      !nationalities.some((n) => n.code === nationalityCode));

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!nationality || nationality.length !== 2) {
        setServices([]);
        return;
      }
      void (async () => {
        const hadServices = servicesRef.current.length > 0;
        if (!hadServices) setLoadingServices(true);
        try {
          const fetchServices = (currency: string) =>
            fetchApiEnvelope<{
              services: Service[];
              currency: string;
              currencies: TVisibleCatalogCurrency[];
              localPricedServiceIds: string[];
            }>(
              apiHref(
                `/catalog/services?nationality=${encodeURIComponent(nationality)}${
                  currency ? `&currency=${encodeURIComponent(currency)}` : ""
                }`,
              ),
            );
          let res = await fetchServices(displayCurrency);
          if (!res.ok && displayCurrency) {
            currencyTouchedRef.current = false;
            res = await fetchServices("");
          }
          if (cancelled) return;
          if (!res.ok) {
            setError(res.error.message);
            setServices([]);
          } else {
            setServices(res.data.services);
            setVisibleCurrencies(res.data.currencies ?? []);
            localPricedServiceIdsRef.current = res.data.localPricedServiceIds ?? [];
            if (!currencyTouchedRef.current && res.data.currency) {
              setDisplayCurrency(res.data.currency);
            }
            setError(null);
          }
        } finally {
          if (!cancelled) setLoadingServices(false);
        }
      })();
    });
    return () => {
      cancelled = true;
      if (servicesRef.current.length === 0) setLoadingServices(false);
    };
  }, [nationality, displayCurrency, catalogReloadEpoch]);

  useEffect(() => {
    const code = nationality.trim().toUpperCase();
    if (code.length !== 2) return;
    trackEventOnce(
      APPLY_FUNNEL_EVENTS.applicationStarted,
      { step: 2, step_name: "currency_visa", nationality: code },
      APPLY_FUNNEL_EVENTS.applicationStarted,
    );
  }, [nationality]);

  useEffect(() => {
    if (loadingServices || !nationality) return;
    if (services.length === 0) return;
    trackEventOnce(
      APPLY_FUNNEL_EVENTS.eligibilityCompleted,
      { nationality, visa_count: services.length },
      `${APPLY_FUNNEL_EVENTS.eligibilityCompleted}:${nationality}`,
    );
  }, [loadingServices, nationality, services]);

  useEffect(() => {
    if (chooserPhase !== "results" || !answers.stay || !nationality) return;
    const count = filterGuidedServices(services, {
      stay: answers.stay,
      entry: answers.entry,
      kind: answers.kind,
    }).length;
    if (count === 0) return;
    trackEventOnce(
      APPLY_FUNNEL_EVENTS.visaListViewed,
      {
        nationality,
        stay: answers.stay,
        entry: answers.entry,
        kind: answers.kind,
        visa_count: count,
      },
      `${APPLY_FUNNEL_EVENTS.visaListViewed}:${nationality}:${answers.stay}:${answers.entry}:${answers.kind}`,
    );
  }, [chooserPhase, answers.stay, answers.entry, answers.kind, nationality, services]);

  useEffect(() => {
    if (!serviceId || !nationality) return;
    const selected = services.find((s) => s.id === serviceId);
    if (!selected) return;
    if (!displayCurrency && selected.displayPriceMinor) return;
    const priceMinor = toDisplayMinor(selected, displayCurrency);
    trackEventOnce(
      APPLY_FUNNEL_EVENTS.visaSelected,
      {
        nationality,
        service_id: serviceId,
        stay: answers.stay,
        entry: answers.entry,
        duration_days: selected.durationDays,
        currency: displayCurrency,
        visa_name: selected.name,
        ...(priceMinor !== null ? { value: priceMinor / 100 } : {}),
      },
      `${APPLY_FUNNEL_EVENTS.visaSelected}:${nationality}:${serviceId}`,
    );
  }, [serviceId, nationality, services, answers.stay, answers.entry, displayCurrency]);

  useEffect(() => {
    if (!nationality) return;
    writeChooserDraft(nationality, {
      displayCurrency,
      serviceId,
      stay: answers.stay,
      entry: answers.entry,
      kind: answers.kind,
      phase: chooserPhase,
      additionalTravelers,
      email,
      travelDate,
    });
  }, [nationality, displayCurrency, serviceId, answers, chooserPhase, additionalTravelers, email, travelDate]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const res = await fetchApiEnvelope<TTravelWindow>(apiHref("/apply/travel-window"), {
        cache: "no-store",
      });
      if (cancelled) return;
      if (!res.ok) {
        setTravelWindowFailed(true);
        return;
      }
      setTravelWindowFailed(false);
      setTravelWindow(res.data);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!serviceId || !nationality || !displayCurrency) return;
    const partySize = 1 + additionalTravelers.length;
    setSpeedQuote((current) => (current && current.travellerCount !== partySize ? null : current));
    const params = new URLSearchParams({
      serviceId,
      currency: displayCurrency,
      nationality,
      travellerCount: String(partySize),
    });
    let cancelled = false;
    const run = async () => {
      const res = await fetchApiEnvelope<{
        fastTrackAvailable: boolean;
        currency: string;
        travellerCount: number | null;
        fastTrack: { unitAmountMinor: string; sumAmountMinor: string | null } | null;
      }>(apiHref(`/apply/processing-quote?${params.toString()}`), { cache: "no-store" });
      if (cancelled) return;
      if (!res.ok || res.data.travellerCount !== partySize) {
        setSpeedQuote((current) => (current && current.travellerCount !== partySize ? null : current));
        return;
      }
      setSpeedQuote(res.data);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [serviceId, nationality, displayCurrency, additionalTravelers.length]);

  useEffect(() => {
    if (!editingApplicationId) return;
    const epochAtStart = quoteEpoch.current;
    let cancelled = false;
    const run = async () => {
      const res = await fetchApiEnvelope<TClientQuotePreview>(
        apiHref(`/applications/${encodeURIComponent(editingApplicationId)}/quote-preview`),
        { cache: "no-store" },
      );
      if (cancelled || quoteEpoch.current !== epochAtStart || !res.ok) return;
      setSavedQuote(res.data);
      setProcessingSpeed(res.data.processingSpeed === "fast_track" ? "fast_track" : "standard");
      setProcessingSpeedSource(res.data.processingSpeedSource === "customer" ? "customer" : "system");
      const savedServiceId = res.data.visaLines[0]?.serviceId;
      if (savedServiceId) setServiceId(savedServiceId);
      if (res.data.travelDate) setTravelDate(res.data.travelDate);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [editingApplicationId]);

  const fastTrackHidden = Boolean(speedQuote && !speedQuote.fastTrackAvailable);
  const speedForSubmit = savedQuote
    ? savedQuote.processingSpeed === "fast_track"
      ? "fast_track"
      : "standard"
    : fastTrackHidden && processingSpeed === "fast_track"
      ? "standard"
      : processingSpeed;
  const sourceForSubmit = savedQuote
    ? savedQuote.processingSpeedSource === "customer"
      ? "customer"
      : "system"
    : fastTrackHidden && processingSpeed === "fast_track"
      ? "system"
      : processingSpeedSource;
  const chosenTravelDate = travelDate.trim();
  const travelDays =
    chosenTravelDate && travelWindow
      ? calendarDaysBetween(travelWindow.todayUae, chosenTravelDate)
      : null;
  const daysUntil = travelDays !== null && travelDays >= 0 ? travelDays : null;
  const recommendFast =
    chosenTravelDate.length > 0 &&
    travelWindow !== null &&
    daysUntil !== null &&
    daysUntil < travelWindow.fastTrackThresholdDays;
  const fastTrackForSale = Boolean(speedQuote?.fastTrackAvailable);
  const speedNote = speedQuote
    ? speedUi({
        preview: {
          recommendFastTrack: recommendFast,
          daysUntilTravel: daysUntil,
          processingSpeed: speedForSubmit,
          processingSpeedSource: sourceForSubmit,
        },
        fastTrackAvailable: fastTrackForSale,
        switchedBack: false,
      }).note
    : null;
  const speedRelative = daysUntil !== null ? relativeArrivalLabel(locale, daysUntil, t) : "";
  const fastTrackPartyAmounts =
    speedQuote?.fastTrack?.sumAmountMinor && speedQuote.travellerCount
      ? {
          price: formatMinorAmount(speedQuote.fastTrack.unitAmountMinor, speedQuote.currency, locale, "code"),
          n: String(speedQuote.travellerCount),
          sum: formatMinorAmount(speedQuote.fastTrack.sumAmountMinor, speedQuote.currency, locale, "code"),
        }
      : null;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!nationality) {
      setError(t("start.chooseServiceError"));
      return;
    }
    const travelers: TPartyTravelerDraft[] = [
      { key: "primary", kind: answers.kind, serviceId },
      ...additionalTravelers,
    ];
    const ready = assertTravelersReady(travelers, partyMaxTravelers);
    if (!ready.ok) {
      const missing = ready.missingKeys ?? [];
      setMissingVisaKeys(missing);
      setError(
        ready.code === "maxTravelers"
          ? t("start.party.maxTravelers", { count: partyMaxTravelers })
          : t(`start.party.${ready.code}`),
      );
      if (missing.length > 0) {
        queueMicrotask(() => {
          const first = missing[0];
          document.getElementById(`party-traveler-${first}`)?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
          const visa = document.getElementById(`party-traveler-visa-${first}`);
          if (visa instanceof HTMLSelectElement) visa.focus();
        });
      }
      return;
    }
    setMissingVisaKeys([]);
    let windowForDate = travelWindow;
    if (!windowForDate) {
      const windowRes = await fetchApiEnvelope<TTravelWindow>(apiHref("/apply/travel-window"), {
        cache: "no-store",
      });
      if (windowRes.ok) {
        windowForDate = windowRes.data;
        setTravelWindow(windowRes.data);
      }
    }
    if (travelDate.trim() && windowForDate) {
      const validated = validateTravelDate(travelDate.trim(), {
        required: false,
        todayUae: windowForDate.todayUae,
        maxTravelDate: windowForDate.maxTravelDate,
      });
      if (!validated.ok) {
        setError(
          t(travelDateErrorKey(validated.code), {
            maxDate: formatArrivalDate(windowForDate.maxTravelDate, locale),
          }),
        );
        return;
      }
    }
    if (!trimmedEmail) {
      setError(t("start.enterEmailError"));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t("start.enterValidEmailError"));
      return;
    }
    if (editingApplicationId) {
      router.push(`/apply/applications/${encodeURIComponent(editingApplicationId)}`);
      return;
    }
    setSubmitting(true);
    const body: Record<string, unknown> = {
      nationalityCode: nationality,
      serviceId,
      catalogCurrency: displayCurrency,
      guestEmail: trimmedEmail.toLowerCase(),
      travelers: travelers.map((traveler) => ({ serviceId: traveler.serviceId, kind: traveler.kind })),
    };
    if (travelDate.trim()) body.travelDate = travelDate.trim();
    body.processingSpeed = speedForSubmit;
    body.processingSpeedSource = sourceForSubmit;
    const res = await fetchApiEnvelope<{ application: { id: string; isGuest: boolean } }>(
      apiHref("/applications"),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    trackEventOnce(
      APPLY_FUNNEL_EVENTS.applicationLinkSaved,
      {
        nationality,
        service_id: serviceId,
        currency: displayCurrency,
        application_id: res.data.application.id,
        is_guest: res.data.application.isGuest,
      },
      `${APPLY_FUNNEL_EVENTS.applicationLinkSaved}:${res.data.application.id}`,
    );
    tagClarityApplication({
      applicationId: res.data.application.id,
      paymentStatus: "unpaid",
      nationalityCode: nationality,
      currency: displayCurrency,
    });
    router.push(`/apply/applications/${res.data.application.id}`);
  }

  const addTraveler = () => {
    if (editingApplicationId) return;
    const kind: TTravelerKind = answers.stay
      ? (kindOptionsForStay(services, answers.stay)[0] ?? "adult")
      : "adult";
    const shortlist = answers.stay
      ? filterPartyVisaOptions(services, { stay: answers.stay, kind })
      : [];
    setAdditionalTravelers((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        kind,
        serviceId: resolvePartyTravelerServiceId(shortlist, ""),
      },
    ]);
  }

  const removeTraveler = (key: string) => {
    if (editingApplicationId) return;
    setAdditionalTravelers((prev) => prev.filter((t) => t.key !== key));
    setMissingVisaKeys((prev) => prev.filter((k) => k !== key));
  }

  const updateTraveler = (key: string, patch: Partial<TPartyTravelerDraft>) => {
    if (editingApplicationId) return;
    setAdditionalTravelers((prev) => prev.map((t) => (t.key === key ? { ...t, ...patch } : t)));
    if (patch.serviceId) {
      setMissingVisaKeys((prev) => prev.filter((k) => k !== key));
    }
  }

  const stayCount = stayOptionsForChooser(services).length;
  const chooserHasBack =
    applyStep !== "visa" ||
    chooserPhase === "date" ||
    chooserPhase === "kind" ||
    (chooserPhase === "entry" && stayCount > 0) ||
    (chooserPhase === "results" &&
      (stayCount > 0 ||
        Boolean(answers.stay && needsEntryQuestion(services, answers.stay)) ||
        Boolean(answers.stay && needsKindQuestion(services, answers.stay, answers.entry))));
  const showHomePrevious = !chooserHasBack;

  useEffect(() => {
    if (!answers.stay || editingApplicationId) return;
    setAdditionalTravelers((prev) => {
      let changed = false;
      const next = prev.map((traveler) => {
        const shortlist = filterPartyVisaOptions(services, {
          stay: answers.stay!,
          kind: traveler.kind,
        });
        const serviceId = resolvePartyTravelerServiceId(shortlist, traveler.serviceId);
        if (serviceId !== traveler.serviceId) {
          changed = true;
          return { ...traveler, serviceId };
        }
        return traveler;
      });
      return changed ? next : prev;
    });
  }, [services, answers.stay, editingApplicationId]);

  const primaryService = services.find((s) => s.id === serviceId) ?? null;
  useEffect(() => {
    if (!editingApplicationId || !primaryService) return;
    setAnswers({
      stay: primaryService.stayBucket,
      entry: primaryService.entryKind === "multiple" ? "multiple" : "single",
      kind: primaryService.travelerKind === "child" ? "child" : "adult",
    });
  }, [editingApplicationId, primaryService]);
  const selectedServices = [
    primaryService,
    ...additionalTravelers.map((t) => services.find((s) => s.id === t.serviceId) ?? null),
  ].filter((s): s is Service => s !== null);
  const totalMinor = (() => {
    let sum = 0;
    for (const s of selectedServices) {
      const m = toDisplayMinor(s, displayCurrency);
      if (m === null) return null;
      sum += m;
    }
    return sum;
  })();
  const partySize = 1 + additionalTravelers.length;
  const fastTrackSumMinor =
    speedForSubmit === "fast_track"
      ? matchingFastTrackSumMinor(speedQuote, partySize, displayCurrency)
      : null;
  const checkoutMinor =
    speedForSubmit === "fast_track" && !fastTrackSumMinor
      ? null
      : preApplicationCheckoutTotalMinor(totalMinor, speedForSubmit, fastTrackSumMinor);
  const quotedMinor = tripListCheckoutMinor({
    hasApplication: Boolean(editingApplicationId),
    quoteTotalAmountMinor: savedQuote?.totalAmountMinor ?? null,
    localMinor: checkoutMinor,
  });
  const totalText = savedQuote
    ? formatMinorAmount(savedQuote.totalAmountMinor, savedQuote.currency, locale, "code")
    : quotedMinor === null
      ? null
      : formatDisplayMinor(quotedMinor, displayCurrency, locale);
  const extrasOffered = includeExtras || extrasFromQuery || insuranceStepOffered(savedQuote);
  const editReturn = editingApplicationId
    ? editTripReturnHrefs({
        applicationId: editingApplicationId,
        fromPayment: cameFromPayment,
        locked: Boolean(savedQuote?.locked),
        extrasOffered,
      })
    : null;
  const editCompletedThrough = ((): number | undefined => {
    if (!editingApplicationId) return undefined;
    const from = savedQuote?.locked ? "payment" : tripFrom;
    if (from === "payment") return extrasOffered ? 3 : 2;
    if (from === "extras") return 2;
    if (from === "details") return 1;
    return undefined;
  })();
  const visaLabelFor = (service: Service): string =>
    customerFacingServiceName(service.name, locale, t, {
      durationDays: service.durationDays,
      entries: service.entries,
      travelerKind: service.travelerKind,
    });
  const quoteVisaItems: TVisaRecapItem[] =
    savedQuote === null
      ? []
      : savedQuote.visaLines.flatMap((line) => {
          const matched = services.find((row) => row.id === line.serviceId);
          if (!matched) return [];
          return [
            {
              key: matched.id,
              label: visaLabelFor(matched),
              amountMinor: parseVisaAmountMinor(line.amountMinor),
            },
          ];
        });
  const liveVisaItems: TVisaRecapItem[] = selectedServices.map((service) => {
    const minor = toDisplayMinor(service, displayCurrency);
    return {
      key: service.id,
      label: visaLabelFor(service),
      amountMinor: minor === null ? null : BigInt(Math.trunc(minor)),
    };
  });
  const useQuoteVisas =
    savedQuote !== null && quoteVisaItems.length > 0 && quoteVisaItems.length === savedQuote.visaLines.length;
  const mixedVisaGroupsForParty = mixedVisaGroups(useQuoteVisas ? quoteVisaItems : liveVisaItems);
  const formatVisaGroupAmount = (amountMinor: bigint): string => {
    if (useQuoteVisas && savedQuote) {
      return formatMinorAmount(amountMinor.toString(), savedQuote.currency, locale, "code");
    }
    return formatDisplayMinor(amountMinor.toString(), displayCurrency, locale) ?? "";
  };
  const mixedVisaLines: ISummaryPriceLine[] = mixedVisaGroupsForParty.map((group) => ({
    key: `${group.key}:${group.amountMinor === null ? "" : group.amountMinor.toString()}`,
    label: group.label,
    count: group.count,
    amount: group.amountMinor === null ? "" : formatVisaGroupAmount(group.amountMinor),
  }));
  const summaryPriceLines: ISummaryPriceLine[] = savedQuote
    ? groupedExtraLines(savedQuote).map((row) => ({
        key: row.key,
        label: row.key === "fast_track" ? t("extras.recap.fastTrack") : t("extras.recap.insurance"),
        count: row.count,
        amount: formatMinorAmount(row.amountMinor, savedQuote.currency, locale, "code"),
      }))
    : speedForSubmit === "fast_track" && fastTrackPartyAmounts && speedQuote?.travellerCount
      ? [
          {
            key: "fast_track",
            label: t("extras.recap.fastTrack"),
            count: speedQuote.travellerCount,
            amount: fastTrackPartyAmounts.sum,
          },
        ]
      : [];
  const showListContinue = applyStep === "visa" && chooserPhase === "results" && Boolean(serviceId);
  const showTravellerContinue = applyStep === "travellers" && partyEnabled;
  const showEmailContinue = applyStep === "email" && Boolean(serviceId);
  const stepCardRef = useRef<HTMLElement>(null);
  const skipApplyStepScroll = useRef(true);
  useEffect(() => {
    if (skipApplyStepScroll.current) {
      skipApplyStepScroll.current = false;
      return;
    }
    const root = stepCardRef.current;
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rail = root.closest("form")?.querySelector("[data-apply-step-scroll]");
    const target = rail instanceof HTMLElement ? rail : root;
    target.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    const heading = root.querySelector("h1, h2, h3");
    if (heading instanceof HTMLElement) heading.focus({ preventScroll: true });
  }, [applyStep]);

  if (loadingList) {
    return (
      <div className="space-y-6 pb-24" aria-busy="true">
        <ChooserCardHeader nationalityName={nationalityName} />
        <ClientStartStepSkeleton />
      </div>
    );
  }

  if (nationalityUnavailable) {
    return (
      <div className="space-y-4 pb-24">
        <ChooserCardHeader nationalityName={nationalityName} />
        <p className="text-muted-foreground text-sm leading-relaxed" role="alert">
          {t("start.nationalityUnavailable", {
            nationality: nationalityDisplayName(nationalityCode, nationalities, locale),
          })}
        </p>
        <ClientButton type="button" brand="cta" onClick={() => router.push("/")}>
          {t("start.backToHome")}
        </ClientButton>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-8 pb-24" data-clarity-mask="true">
      {error ? (
        <p className="text-error border-error/30 bg-error/5 rounded-2xl border px-4 py-3 text-sm leading-relaxed">
          {error}
        </p>
      ) : null}

      {serviceId ? (
        <div data-apply-step-scroll="" className="scroll-mt-[var(--wp-shell-header-height,130px)]">
          <ApplyStepsRail
            currentStep={2}
            includeExtras={extrasOffered}
            applicationId={editingApplicationId ?? undefined}
            completedThrough={editCompletedThrough}
          />
        </div>
      ) : null}

      <div className={serviceId ? "lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start lg:gap-6" : undefined}>
        <div className={serviceId ? "order-2 min-w-0 space-y-6 lg:order-1" : undefined}>
          {nationality ? (
        <section ref={stepCardRef} className="scroll-mt-[var(--wp-shell-header-height,130px)] space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <ChooserCardHeader nationalityName={nationalityName} />
            <div className={cn("flex items-center gap-1 sm:pt-1", editingApplicationId && "hidden")} role="group" aria-label={t("start.showPricesIn")}>
              {visibleCurrencies.map((c) => {
                const active = displayCurrency === c.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      currencyTouchedRef.current = true;
                      setDisplayCurrency(c.code);
                    }}
                    className={cn(
                      "min-h-11 rounded-xl border-2 px-3 text-xs font-bold uppercase tracking-widest",
                      active ? "border-secondary bg-secondary text-white"
                        : "border-border bg-card text-foreground hover:border-secondary",
                    )}
                  >
                    {c.code}
                  </button>
                );
              })}
            </div>
          </div>

          {editingApplicationId ? (
            <EditTripSummary
              visaNames={(savedQuote?.visaLines ?? [])
                .map((line) => services.find((service) => service.id === line.serviceId)?.name)
                .filter((name): name is string => Boolean(name))}
              fallbackName={primaryService?.name ?? null}
              travellerCount={savedQuote?.travellerCount ?? partySize}
              travelDate={savedQuote?.travelDate ?? travelDate}
              speed={speedForSubmit}
              totalText={totalText}
              priceLines={summaryPriceLines}
              mixedVisaLines={mixedVisaLines}
              returnHref={editReturn?.backHref ?? `/apply/applications/${encodeURIComponent(editingApplicationId)}`}
              previousHref={editReturn?.previousHref ?? null}
            />
          ) : applyStep !== "visa" ? null : !nationality ? null : loadingServices && services.length === 0 ? (
            <div className="min-[1025px]:flex min-[1025px]:min-h-[442px] min-[1025px]:[&>*]:flex-1">
              <ClientServiceCardsSkeleton />
            </div>
          ) : (
            <GuidedVisaChooser
              services={services}
              formatPrice={(s) => formatPriceForDisplay(s, displayCurrency, locale)}
              selectedServiceId={serviceId}
              onSelectService={(id) => {
                if (editingApplicationId) return;
                setServiceId(id);
                setApplyStep("visa");
                if (currencyTouchedRef.current) return;
                const next = pickDefaultCatalogCurrency({
                  visible: visibleCurrencies,
                  localPricedServiceIds: localPricedServiceIdsRef.current,
                  selectedServiceId: id,
                });
                if (next && next !== displayCurrency) setDisplayCurrency(next);
              }}
              partyEnabled={false}
              choicesLocked={Boolean(editingApplicationId)}
              onAnswersChange={(next) => {
                if (editingApplicationId) return;
                setAnswers((current) =>
                  current.stay === next.stay && current.entry === next.entry && current.kind === next.kind
                    ? current
                    : next,
                );
              }}
              onPhaseChange={(next) => {
                setChooserPhase(next);
                if (next !== "results") setApplyStep("visa");
              }}
              initialPhase={chooserPhase}
              initialStay={answers.stay}
              initialEntry={answers.entry}
              initialKind={answers.kind}
              showDateStep={
                travelWindowFailed ? false : travelWindow ? travelWindow.showTravelDateStep : true
              }
              travelDate={travelDate}
              onTravelDateChange={(value) => {
                if (!editingApplicationId) setTravelDate(value);
              }}
              todayUae={travelWindow?.todayUae}
              maxTravelDate={travelWindow?.maxTravelDate}
              selectedVisaExtra={
                <VisaSpeedChoice
                  fastTrackAvailable={fastTrackForSale}
                  selected={speedForSubmit}
                  recommend={recommendFast && fastTrackForSale}
                  note={speedNote}
                  relative={speedRelative}
                  unitText={
                    speedQuote?.fastTrack
                      ? t("extras.speed.fast.price", {
                          price: formatMinorAmount(speedQuote.fastTrack.unitAmountMinor, speedQuote.currency, locale, "code"),
                        })
                      : null
                  }
                  sumText={
                    speedQuote?.travellerCount && speedQuote.travellerCount > 1 && fastTrackPartyAmounts
                      ? t("extras.perTravellerSum", {
                          ...fastTrackPartyAmounts,
                          travellersWord: pluralMessage(t, "extras.travellers", locale, speedQuote.travellerCount),
                        })
                      : null
                  }
                  onSelect={(speed) => {
                    if (!editingApplicationId) {
                      setProcessingSpeed(speed);
                      setProcessingSpeedSource("customer");
                      return;
                    }
                    if (speed === speedForSubmit) return;
                    const previous = speedForSubmit;
                    const hadSavedQuote = savedQuote !== null;
                    const epoch = ++quoteEpoch.current;
                    const applyPreview = (preview: TClientQuotePreview) => {
                      setSavedQuote(preview);
                      setProcessingSpeed(preview.processingSpeed === "fast_track" ? "fast_track" : "standard");
                      setProcessingSpeedSource(
                        preview.processingSpeedSource === "customer" ? "customer" : "system",
                      );
                    };
                    const restoreQuoteIfMissing = async () => {
                      if (!reloadQuoteAfterFailedSpeedPatch(hadSavedQuote)) {
                        setProcessingSpeed(speedCommitFromPatch({ previous, requested: speed, ok: false }));
                        return;
                      }
                      try {
                        const preview = await fetchApiEnvelope<TClientQuotePreview>(
                          apiHref(`/applications/${encodeURIComponent(editingApplicationId)}/quote-preview`),
                          { cache: "no-store" },
                        );
                        if (quoteEpoch.current !== epoch) return;
                        if (!preview.ok) {
                          setProcessingSpeed(speedCommitFromPatch({ previous, requested: speed, ok: false }));
                          return;
                        }
                        applyPreview(preview.data);
                      } catch {
                        if (quoteEpoch.current !== epoch) return;
                        setProcessingSpeed(speedCommitFromPatch({ previous, requested: speed, ok: false }));
                      }
                    };
                    void (async () => {
                      try {
                        const res = await fetchApiEnvelope<TClientQuotePreview>(
                          apiHref(`/applications/${encodeURIComponent(editingApplicationId)}/trip`),
                          {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ processingSpeed: speed, speedContext: "visa-list" }),
                          },
                        );
                        if (quoteEpoch.current !== epoch) return;
                        if (!res.ok) {
                          const reason = reasonFromErrorDetails(res.error.details);
                          const locked = res.status === 409 || res.error.code === "CHECKOUT_FROZEN";
                          setError(
                            tripSpeedErrorMessage({
                              status: res.status,
                              code: res.error.code,
                              message: locked ? t("extras.locked") : t(tripFailureMessageKey(reason)),
                              lockedMessage: t("extras.locked"),
                              genericMessage: t("extras.error.update"),
                            }),
                          );
                          await restoreQuoteIfMissing();
                          return;
                        }
                        setError(null);
                        applyPreview(res.data);
                        const savedSpeed = res.data.processingSpeed === "fast_track" ? "fast_track" : "standard";
                        setProcessingSpeed(speedCommitFromPatch({ previous, requested: savedSpeed, ok: true }));
                      } catch {
                        if (quoteEpoch.current !== epoch) return;
                        setError(t("extras.error.update"));
                        await restoreQuoteIfMissing();
                      }
                    })();
                  }}
                />
              }
            />
          )}

          {applyStep === "travellers" && partyEnabled ? (
            <div className="border-border bg-card space-y-3 rounded-2xl border-2 px-5 py-5">
              <p className="text-foreground text-sm font-semibold">{t("chooser.travellingWithOthersTitle")}</p>
              <p className="text-muted-foreground text-sm leading-relaxed">{t("chooser.travellingWithOthersBody")}</p>
              <button
                type="button"
                onClick={addTraveler}
                disabled={Boolean(editingApplicationId) || !canAddTraveler(additionalTravelers.length + 1, partyMaxTravelers)}
                className="border-secondary text-secondary hover:bg-secondary hover:text-white rounded-xl border-2 px-4 py-2 text-xs font-bold uppercase tracking-widest transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t("chooser.addTraveller")}
              </button>
            </div>
          ) : null}

          {applyStep === "travellers" && serviceId && partyEnabled && additionalTravelers.length > 0 ? (
            <div className="space-y-4">
              {additionalTravelers.map((traveler, idx) => {
                const shortlist = answers.stay
                  ? filterPartyVisaOptions(services, {
                      stay: answers.stay,
                      kind: traveler.kind,
                    }).flatMap((opt) => services.filter((s) => s.id === opt.id))
                  : [];
                const visaMissing = missingVisaKeys.includes(traveler.key);
                const visaFieldId = `party-traveler-visa-${traveler.key}`;
                const onlyVisa = shortlist.length === 1 ? shortlist[0] : null;
                const onlyVisaName = onlyVisa
                  ? customerFacingServiceName(onlyVisa.name, locale, t, {
                      durationDays: onlyVisa.durationDays,
                      entries: onlyVisa.entries,
                      travelerKind: onlyVisa.travelerKind,
                    })
                  : "";
                return (
                  <div
                    id={`party-traveler-${traveler.key}`}
                    key={traveler.key}
                    className={cn(
                      "space-y-4 rounded-2xl border-2 p-5",
                      visaMissing
                        ? "border-error bg-error/5"
                        : "border-border bg-muted/30",
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-foreground text-sm font-semibold">
                        {t("start.party.travellerNumber", { number: idx + 2 })}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeTraveler(traveler.key)}
                        disabled={Boolean(editingApplicationId)}
                        className="text-muted-foreground hover:text-error text-xs font-semibold uppercase tracking-widest disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t("start.party.remove")}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(answers.stay
                        ? kindOptionsForStay(services, answers.stay)
                        : (["adult", "child"] as const)
                      ).map((k) => (
                        <button
                          key={k}
                          type="button"
                          disabled={Boolean(editingApplicationId)}
                          onClick={() =>
                            updateTraveler(traveler.key, {
                              kind: k,
                              serviceId: resolvePartyTravelerServiceId(
                                answers.stay
                                  ? filterPartyVisaOptions(services, {
                                      stay: answers.stay,
                                      kind: k,
                                    })
                                  : [],
                                "",
                              ),
                            })
                          }
                          className={cn(
                            "border-border bg-card text-foreground rounded-xl border-2 px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                            traveler.kind === k ? "border-primary bg-accent/25" : "hover:border-secondary",
                          )}
                        >
                          {k === "adult" ? t("start.party.adult") : t("start.party.child")}
                        </button>
                      ))}
                    </div>
                    {onlyVisa ? (
                      <div className="min-w-0 space-y-1.5">
                        <p className="border-secondary/30 bg-card text-foreground min-w-0 break-words text-pretty rounded-xl border-2 px-3 py-3 text-sm font-semibold">
                          <bdi className="break-words" title={onlyVisaName}>
                            {onlyVisaName}
                          </bdi>
                          {(() => {
                            const price = formatPriceForDisplay(onlyVisa, displayCurrency, locale);
                            return price ? ` — ${price.text}` : "";
                          })()}
                        </p>
                        {visaMissing ? (
                          <p className="text-error text-xs font-medium" role="alert">
                            {t("start.party.chooseVisaForThis")}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <label htmlFor={visaFieldId} className="text-foreground text-sm font-medium">
                          {t("start.party.visaForTraveller", { number: idx + 2 })}
                        </label>
                        <select
                          id={visaFieldId}
                          value={traveler.serviceId}
                          disabled={Boolean(editingApplicationId)}
                          aria-invalid={visaMissing || undefined}
                          aria-describedby={visaMissing ? `${visaFieldId}-error` : undefined}
                          onChange={(e) => updateTraveler(traveler.key, { serviceId: e.target.value })}
                          className={cn(
                            "bg-card text-foreground w-full min-w-0 break-words text-pretty rounded-xl border-2 px-3 py-3 text-sm",
                            visaMissing ? "border-error" : "border-border",
                          )}
                        >
                          <option value="">{t("start.party.chooseVisaOption")}</option>
                          {shortlist.map((s) => {
                            const price = formatPriceForDisplay(s, displayCurrency, locale);
                            const visaName = customerFacingServiceName(s.name, locale, t, {
                              durationDays: s.durationDays,
                              entries: s.entries,
                              travelerKind: s.travelerKind,
                            });
                            const optionLabel = price ? `${visaName} — ${price.text}` : visaName;
                            return (
                              <option key={s.id} value={s.id} title={optionLabel}>
                                {optionLabel}
                              </option>
                            );
                          })}
                        </select>
                        {visaMissing ? (
                          <p
                            id={`${visaFieldId}-error`}
                            className="text-error text-xs font-medium"
                            role="alert"
                          >
                            {t("start.party.chooseVisaForThis")}
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          {applyStep === "email" && serviceId && !editingApplicationId ? (
            <>
              <p className="text-muted-foreground text-xs leading-relaxed">
                {t("start.priceIncludesNote")}
              </p>

              <div className="border-border/80 space-y-6 border-t pt-6">
                <ClientField id="apply-email" label={t("start.emailLabel")}>
                  <ClientInput
                    id="apply-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("start.emailPlaceholder")}
                    className="rounded-xl max-[1025px]:h-11 max-[1025px]:min-h-11"
                  />
                  <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                    {t("start.emailHelper")}
                  </p>
                </ClientField>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {!editingApplicationId && serviceId && (totalText || speedForSubmit) ? (
        <div className="border-secondary/20 bg-secondary/5 space-y-2 rounded-2xl border-2 px-5 py-4">
          <ProcessingSpeedLine speed={speedForSubmit} />
          {mixedVisaLines.length > 1 ? (
            <SummaryPriceLines lines={mixedVisaLines} className="lg:hidden" testId="mixed-visa-line" />
          ) : null}
          <SummaryPriceLines lines={summaryPriceLines} className="lg:hidden" />
          {totalText ? (
            <div className="flex flex-wrap items-baseline justify-between gap-3 text-sm lg:hidden">
              <p className="text-foreground font-bold">{t("start.totalLabel")}</p>
              <p className="text-foreground text-end text-base font-bold tabular-nums">
                <bdi>{totalText}</bdi>
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
      {!editingApplicationId && serviceId && (showListContinue || showTravellerContinue || showEmailContinue) ? (
        <div className={APPLY_PRIMARY_CTA_ROW_CLASS}>
          {applyStep !== "visa" ? (
            <ClientButton
              type="button"
              brand="white"
              className={APPLY_STEP_PREVIOUS_CLASS}
              onClick={() => setApplyStep(applyStep === "email" && partyEnabled ? "travellers" : "visa")}
            >
              {t("start.previousButton")}
            </ClientButton>
          ) : null}
          {showEmailContinue ? (
            <ClientButton
              key="apply-email-submit"
              type="submit"
              brand="cta"
              disabled={submitting || loadingList}
              className={APPLY_PRIMARY_CTA_CLASS}
            >
              {submitting ? (
                <>
                  <Loader2 className="me-2 size-4 animate-spin" aria-hidden />
                  {t("start.loading")}
                </>
              ) : (
                t("start.continueWithVisa")
              )}
            </ClientButton>
          ) : (
            <ClientButton
              key="apply-step-continue"
              type="button"
              brand="cta"
              className={APPLY_PRIMARY_CTA_CLASS}
              onClick={(event) => {
                event.preventDefault();
                setApplyStep(showListContinue && partyEnabled ? "travellers" : "email");
              }}
            >
              {t("start.continue")}
            </ClientButton>
          )}
        </div>
      ) : null}
        </div>
        {serviceId && primaryService ? (
          <div
            className={cn(
              "mt-6 self-start lg:sticky lg:top-[calc(var(--wp-shell-header-height,1rem)+1rem)] lg:order-2 lg:mt-0",
              applyStep === "visa" && !editingApplicationId && "max-lg:hidden",
            )}
          >
            <SelectedVisaSummary
              service={primaryService}
              answers={answers}
              travelerCount={savedQuote?.travellerCount ?? 1 + additionalTravelers.length}
              totalText={totalText}
              price={formatPriceForDisplay(primaryService, displayCurrency, locale)}
              badges={badges}
              priceLines={summaryPriceLines}
              mixedVisaLines={mixedVisaLines}
            />
          </div>
        ) : null}
      </div>

      <div className="flex flex-col-reverse items-stretch gap-3 pt-1 sm:flex-row sm:items-center sm:justify-end">
        {showHomePrevious && !editingApplicationId ? (
          <ClientButton
            type="button"
            brand="white"
            className={APPLY_STEP_PREVIOUS_CLASS}
            onClick={() => router.push("/")}
          >
            {t("start.previousButton")}
          </ClientButton>
        ) : null}
        {/* <ClientNavLink href="/portal" className="text-muted-foreground hover:text-foreground text-sm pb-1">
          My applications
        </ClientNavLink>
        <ClientNavLink href="/apply/track" className="text-muted-foreground hover:text-foreground text-sm pb-1">
          Track an application →
        </ClientNavLink> */}
      </div>
    </form>
  );
}
