"use client";

import Link from "next/link";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { cn } from "@/lib/utils";
import { ClientDraftPanelSkeleton } from "@/components/client/client-loading";
import { StaleResumeNotice } from "@/components/apply/stale-resume-notice";
import { ApplyDocumentWizard } from "./draft/apply-document-wizard";
import { DraftPanelError } from "./draft/draft-panel-error";
import { useApplicationDraft } from "./draft/use-application-draft";

export function ApplicationDraftPanel({ applicationId }: { applicationId: string }) {
  const t = useCustomerT();
  const draft = useApplicationDraft(applicationId);

  if (draft.staleResume) {
    return (
      <StaleResumeNotice returnPath={`/apply/applications/${encodeURIComponent(applicationId)}`} />
    );
  }

  if (draft.loading) {
    return <ClientDraftPanelSkeleton />;
  }

  if (draft.error || !draft.app) {
    return <DraftPanelError error={draft.error} onRetry={() => void draft.load()} />;
  }

  const actionIsAlert = draft.actionLive === "alert" && Boolean(draft.actionMsg);

  return (
    <div className="space-y-8">
      <p
        role={actionIsAlert ? "alert" : "status"}
        aria-live={actionIsAlert ? "assertive" : "polite"}
        className={cn(
          "text-accent-foreground border-accent/30 bg-accent/15 border-b-2 border-l-accent px-3 py-2 text-sm",
          actionIsAlert ? "max-lg:hidden" : "max-lg:sr-only",
          !draft.actionMsg && "lg:hidden",
        )}
      >
        {draft.actionMsg ?? ""}
      </p>

      <ApplyDocumentWizard
        applicationId={applicationId}
        members={draft.members}
        memberViews={draft.memberStates}
        nationalities={draft.nationalities}
        uploadPresence={draft.uploadPresence}
        wizardCursor={draft.wizardCursor}
        setWizardCursor={draft.setWizardCursor}
        onUpload={(type, file, source) => void draft.onUpload(type, file, source)}
        onCancelUpload={draft.cancelInFlightUpload}
        setSelectedMemberId={draft.setSelectedMemberId}
        waitForPassportExtract={draft.waitForPassportExtract}
        onSaved={() => void draft.load({ silent: true })}
        passportExtractError={actionIsAlert ? draft.actionMsg : null}
      />

      <p className="text-muted-foreground text-center text-xs">
        <Link href="/" className="text-link inline-flex min-h-11 items-center hover:underline">
          {t("draft.startAnotherDraft")}
        </Link>
      </p>
    </div>
  );
}
