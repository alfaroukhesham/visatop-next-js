/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminClarityRecordingLink } from "./admin-clarity-recording-link";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";

describe("AdminClarityRecordingLink", () => {
  afterEach(() => {
    cleanup();
  });

  it("hides the link when the project id is missing", () => {
    const { container } = render(
      <AdminClarityRecordingLink applicationId={APPLICATION_ID} projectId={null} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("link", { name: /view in clarity/i })).not.toBeInTheDocument();
  });

  it("opens the recordings page and shows the application id to copy", async () => {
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
    expect(screen.getByText(APPLICATION_ID)).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /copy application id/i }));
    expect(writeText).toHaveBeenCalledWith(APPLICATION_ID);
    expect(await screen.findByRole("button", { name: /^copied$/i })).toBeInTheDocument();
  });
});
