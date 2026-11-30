/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminClarityRecordingLink } from "./admin-clarity-recording-link";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";
const HELPER_TEXT =
  "Opens Clarity in a new tab. To see this application's recordings, filter by custom tag application_id and paste the id.";

describe("AdminClarityRecordingLink", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("hides the link when the project id is missing", () => {
    const { container } = render(
      <AdminClarityRecordingLink applicationId={APPLICATION_ID} projectId={null} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("link", { name: /view in clarity/i })).not.toBeInTheDocument();
  });

  it("opens the recordings page and shows the application id to copy", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<AdminClarityRecordingLink applicationId={APPLICATION_ID} projectId="waxpllatey" />);

    const link = screen.getByRole("link", { name: /view in clarity/i });
    expect(link).toHaveAttribute(
      "href",
      "https://clarity.microsoft.com/projects/view/waxpllatey/impressions",
    );
    expect(link.getAttribute("href")).not.toContain("?");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("(opens in new tab)")).toHaveClass("sr-only");

    const applicationId = screen.getByText(APPLICATION_ID);
    expect(applicationId).toHaveClass("break-words");
    expect(applicationId).not.toHaveClass("break-all");
    expect(applicationId.parentElement).not.toHaveClass("break-all");
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
    expect(screen.getByText(HELPER_TEXT)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/[→➔➜➡]/);

    const copyButton = screen.getByRole("button", { name: /copy application id/i });
    expect(link.parentElement).toHaveClass("flex", "flex-wrap");
    expect(link.className).toContain("border-border");
    expect(copyButton.className).toContain("border-border");

    fireEvent.click(copyButton);
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(APPLICATION_ID);

    const copied = screen.getByText("Copied");
    expect(copied).toBeInTheDocument();
    expect(copied).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("button", { name: /copy application id/i })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText("Copied")).not.toBeInTheDocument();
  });
});
