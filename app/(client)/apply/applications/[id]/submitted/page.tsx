import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { ApplyAccessDenied } from "@/components/apply/apply-access-denied";
import { ApplyTwoColumn } from "@/components/apply/apply-two-column";
import { CheckoutOrderRecap } from "@/components/apply/checkout-order-recap";
import { SubmittedApplicationClient } from "@/components/apply/submitted-application-client";
import { resolveApplyPageAccess } from "@/lib/applications/apply-page-access";
import { privateApplicationRobots } from "@/lib/applications/private-application-robots";
import { loadChargedRecap } from "@/lib/applications/load-charged-recap";
import { loadPartyMembers } from "@/lib/applications/load-party-members";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { toPublicApplicationWithCharge } from "@/lib/applications/load-application-charge";
import { CUSTOMER_LOCALE_COOKIE, parseCustomerLocale } from "@/lib/i18n/customer-locale";
import { createCustomerT } from "@/lib/i18n/load-customer-catalog";
import { applyTripStepHref, lastTravellerApplicationId } from "@/lib/apply/apply-wizard";
import { loadCheckoutExtraCatalog } from "@/lib/checkout-extras/party-checkout-quote";
import { insuranceOfferedForCurrency } from "@/lib/checkout-extras/party-insurance";

interface ISubmittedApplicationPageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = async (): Promise<Metadata> => {
  const cookieStore = await cookies();
  const t = createCustomerT(parseCustomerLocale(cookieStore.get(CUSTOMER_LOCALE_COOKIE)?.value));
  return {
    title: t("submitted.pageTitle"),
    robots: privateApplicationRobots,
  };
};

const SubmittedApplicationPage = async ({ params }: ISubmittedApplicationPageProps) => {
  const [{ id }, hdrs] = await Promise.all([params, headers()]);
  const access = await resolveApplyPageAccess(id, hdrs.get("cookie"));
  if (access.kind !== "granted") {
    return (
      <ApplyAccessDenied
        access={access}
        returnPath={`/apply/applications/${encodeURIComponent(id)}/submitted`}
      />
    );
  }
  const row = access.row;
  const { members, settled, offered } = await withSystemDbActor(async (tx) => {
    const members = await loadPartyMembers(tx, row);
    const settled = await loadChargedRecap(tx, id);
    const catalog = await loadCheckoutExtraCatalog(tx);
    return {
      members,
      settled,
      offered: insuranceOfferedForCurrency(catalog, row.catalogCurrency || "USD"),
    };
  });
  const cookieStore = await cookies();
  const t = createCustomerT(parseCustomerLocale(cookieStore.get(CUSTOMER_LOCALE_COOKIE)?.value));
  const publicApp = await toPublicApplicationWithCharge(row, t);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <ApplyTwoColumn
        currentStep={offered ? 6 : 5}
        includeExtras={offered}
        applicationId={id}
        tripHref={applyTripStepHref(row.nationalityCode, id)}
        detailsTravellerId={lastTravellerApplicationId(members)}
        hasSelectedVisa
        visaSummary={<CheckoutOrderRecap application={publicApp} members={members} settled={settled} />}
        contentClassName="theme-client-rise mx-auto w-full max-w-2xl"
      >
        <SubmittedApplicationClient applicationId={id} initialApplication={publicApp} />
      </ApplyTwoColumn>
    </div>
  );
};

export default SubmittedApplicationPage;
