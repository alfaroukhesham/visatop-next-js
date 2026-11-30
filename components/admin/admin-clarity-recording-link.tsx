"use client";

import { useEffect, useState, type FC } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { buildClarityRecordingsUrl } from "@/lib/analytics/clarity";
import { cn } from "@/lib/utils";

interface IAdminClarityRecordingLinkProps {
  applicationId: string;
  projectId: string | null;
}

export const AdminClarityRecordingLink: FC<IAdminClarityRecordingLinkProps> = ({
  applicationId,
  projectId,
}) => {
  const [copied, setCopied] = useState(false);
  const href = projectId ? buildClarityRecordingsUrl(projectId) : null;

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!href) return null;

  const copyApplicationId = () => {
    void navigator.clipboard?.writeText(applicationId).then(
      () => {
        setCopied(true);
      },
      () => {
        setCopied(false);
      },
    );
  };

  return (
    <div className="border border-border bg-card space-y-2 p-4" data-testid="clarity-recording-link">
      <div className="flex flex-wrap justify-start gap-2">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-none")}
        >
          <ExternalLink aria-hidden />
          View in Clarity
          <span className="sr-only">(opens in new tab)</span>
        </a>
        <button
          type="button"
          onClick={copyApplicationId}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-none")}
        >
          <Copy aria-hidden />
          <span>
            Copy application id
            <span aria-live="polite">{copied ? " Copied" : ""}</span>
          </span>
        </button>
      </div>
      <p className="text-muted-foreground text-xs">
        Application id <span className="text-foreground font-mono break-words">{applicationId}</span>
      </p>
      <p className="text-muted-foreground max-w-prose text-xs leading-relaxed">
        {`Opens Clarity in a new tab. To see this application's recordings, filter by custom tag application_id and paste the id.`}
      </p>
    </div>
  );
};
