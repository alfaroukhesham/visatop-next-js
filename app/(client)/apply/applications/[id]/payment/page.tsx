import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ApplyAccessDenied } from "@/components/apply/apply-access-denied";
import { ApplyTwoColumn } from "@/components/apply/apply-two-column";
import { CheckoutOrderRecap } from "@/components/apply/checkout-order-recap";
import { CheckoutQuoteProvider } from "@/components/apply/checkout-quote-provider";
import { PaymentDisplayCurrencyProvider } from "@/components/apply/payment-display-currency";
import { MobilePaymentStepLine } from "@/components/apply/mobile-payment-step-line";
import { PayOrderSummary } from "@/components/apply/pay-order-summary";
import { ApplicationPaymentPanel } from "@/components/apply/application-payment-panel";
import { resolveApplyPageAccess } from "@/lib/applications/apply-page-access";
import { privateApplicationRobots } from "@/lib/applications/private-application-robots";
import { loadPaymentUploadPresence } from "@/lib/applications/load-payment-upload-presence";
import { loadPartyMembers } from "@/lib/applications/load-party-members";
import { paymentPanelMayShow } from "@/lib/applications/payment-panel-may-show";
import { toPublicApplication } from "@/lib/applications/public-application";
import { CUSTOMER_LOCALE_COOKIE, parseCustomerLocale } from "@/lib/i18n/customer-locale";
import { createCustomerT } from "@/lib/i18n/load-customer-catalog";
import { applyTripStepHref, lastTravellerApplicationId } from "@/lib/apply/apply-wizard";
import type { TClientQuotePreview } from "@/lib/apply/checkout-extras-ui";
import { previewPartyQuote } from "@/lib/checkout-extras/party-checkout-quote";
import { insuranceStepOffered } from "@/lib/checkout-extras/party-insurance";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { CheckoutLifecycleTracker } from "@/components/apply/checkout-lifecycle-tracker";
import { analyticsCountryFromHeaders } from "@/lib/analytics/geo-country";
import { analyticsDeviceTypeFromUserAgent } from "@/lib/analytics/device-type";
import { recordPaymentPageLoad } from "@/lib/analytics/record-payment-page-load";

interface IApplyApplicationPaymentPageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = async (): Promise<Metadata> => {
  const cookieStore = await cookies();
  const t = createCustomerT(parseCustomerLocale(cookieStore.get(CUSTOMER_LOCALE_COOKIE)?.value));
  return { title: t("payment.pageTitle"), robots: privateApplicationRobots };
};

const ApplyApplicationPaymentPage = async ({ params }: IApplyApplicationPaymentPageProps) => {
  const [{ id }, hdrs, cookieStore] = await Promise.all([params, headers(), cookies()]);
  const t = createCustomerT(parseCustomerLocale(cookieStore.get(CUSTOMER_LOCALE_COOKIE)?.value));
  const access = await resolveApplyPageAccess(id, hdrs.get("cookie"));
  if (access.kind !== "granted") {
    return (
      <ApplyAccessDenied returnPath={`/apply/applications/${encodeURIComponent(id)}/payment`} />
    );
  }
  const row = access.row;
  if (row.paymentStatus === "paid") {
    redirect(`/apply/applications/${encodeURIComponent(id)}/submitted`);
  }

  const { uploads, members, quotePreview } = await withSystemDbActor(async (tx) => {
    const uploads = await loadPaymentUploadPresence(tx, id);
    const members = await loadPartyMembers(tx, row);
    const quotePreview = await previewPartyQuote(tx, id);
    return { uploads, members, quotePreview };
  });
  const publicApp = toPublicApplication(row, undefined, t);
  if (!paymentPanelMayShow(publicApp, uploads)) {
    redirect(`/apply/applications/${encodeURIComponent(id)}`);
  }
  try {
    await withSystemDbActor(async (tx) => {
      await recordPaymentPageLoad(tx, {
        applicationId: id,
        nationalityCode: row.nationalityCode,
        serviceId: row.serviceId,
        countryCode: analyticsCountryFromHeaders(hdrs),
        deviceType: analyticsDeviceTypeFromUserAgent(hdrs.get("user-agent")),
      });
    });
  } catch {
    /* analytics must not block checkout */
  }
  const offered = quotePreview.ok && insuranceStepOffered(quotePreview.preview);
  const trip = applyTripStepHref(row.nationalityCode, id);
  const visaNames = members.map((member) => ({
    name: member.serviceName,
    durationDays: member.durationDays,
    entries: member.entries,
    travelerKind: member.travelerKind,
  }));

  return (
    <CheckoutQuoteProvider
      applicationId={id}
      initialPreview={quotePreview.ok ? (quotePreview.preview as TClientQuotePreview) : null}
    >
      <PaymentDisplayCurrencyProvider>
      <CheckoutLifecycleTracker applicationId={id} />
      <div className="max-w-6xl">
        <ApplyTwoColumn
          currentStep={offered ? 5 : 4}
          includeExtras={offered}
          summaryFrom="always"
          contentFirstOnMobile
          applicationId={id}
          tripHref={trip ? `${trip}&from=payment${offered ? "&extras=1" : ""}` : null}
          detailsTravellerId={lastTravellerApplicationId(members)}
          hasSelectedVisa
          visaSummary={
            <div className="space-y-4">
              <p className="text-secondary text-[10px] font-bold uppercase tracking-[0.2em]">
                {t("start.yourVisaEyebrow")}
              </p>
              <CheckoutOrderRecap
                application={publicApp}
                members={members}
                trackCheckoutViewed
                showProcessingSpeed={false}
                showTitle={false}
                hideTotalOnMobile
              />
            </div>
          }
          contentClassName="theme-client-rise mx-auto w-full max-w-4xl space-y-4 md:space-y-8"
        >
          <header className="space-y-1.5">
            <h1 className="font-heading text-foreground text-xl! font-semibold leading-snug tracking-tight md:text-[1.75rem]!">
              {t("payment.title")}
            </h1>
            <p className="text-muted-foreground max-w-[62ch] text-sm leading-relaxed">
              {t("payment.subtitle")}
            </p>
          </header>
          <PayOrderSummary applicationId={id} visaNames={visaNames} showLineItems={false} />
          <MobilePaymentStepLine step={offered ? 5 : 4} total={offered ? 6 : 5} />
          <ApplicationPaymentPanel applicationId={id} />
        </ApplyTwoColumn>
      </div>
      </PaymentDisplayCurrencyProvider>
    </CheckoutQuoteProvider>
  );
};

export default ApplyApplicationPaymentPage;
