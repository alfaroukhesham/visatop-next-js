/** @vitest-environment jsdom */

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckoutCancelRelease } from "./checkout-cancel-release";

describe("CheckoutCancelRelease", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("releases the open checkout when a provider sends the customer back", async () => {
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(
      async () =>
        new Response(JSON.stringify({ ok: true, data: { cancelled: true }, meta: { requestId: "req-1" } }), {
          status: 200,
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<CheckoutCancelRelease applicationId="app 1" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/applications/app%201/checkout-cancel");
    expect(init?.method).toBe("POST");
  });
});
