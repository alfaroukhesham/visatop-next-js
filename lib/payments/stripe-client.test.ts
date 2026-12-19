import { describe, expect, it } from "vitest";
import { createStripeEmbeddedCheckout, stripeCheckoutFormBody } from "./stripe-client";

describe("createStripeEmbeddedCheckout", () => {
  it("asks Stripe for a card and Link elements session without calling a live account", async () => {
    let seenUrl = "";
    let seenBody = "";
    let seenAuth = "";
    let seenKey = "";
    const session = await createStripeEmbeddedCheckout({
      secretKey: "sk_test_example",
      amountMinor: 150000,
      currency: "ZAR",
      productName: "Visa service — ZA",
      returnUrl: "https://visatop.com/visa-processing/apply/applications/app_1/checkout/return?session_id={CHECKOUT_SESSION_ID}",
      customerEmail: "ada@example.com",
      metadata: { applicationId: "app_1", paymentId: "pay_1", priceQuoteId: "q_1" },
      idempotencyKey: "pay_1",
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        seenUrl = String(url);
        seenBody = String(init?.body ?? "");
        seenAuth = String((init?.headers as Record<string, string>).Authorization);
        seenKey = String((init?.headers as Record<string, string>)["Idempotency-Key"]);
        return new Response(
          JSON.stringify({ id: "cs_test_1", client_secret: "cs_test_secret", status: "open", payment_status: "unpaid" }),
          { status: 200 },
        );
      }) as typeof fetch,
    });

    expect(seenUrl).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(seenAuth).toBe("Bearer sk_test_example");
    expect(seenKey).toBe("pay_1");
    expect(seenBody).toContain("ui_mode=elements");
    expect(seenBody).not.toContain("ui_mode=embedded");
    expect(seenBody).toContain("allowed_payment_method_types%5B0%5D=card");
    expect(seenBody).toContain("allowed_payment_method_types%5B1%5D=link");
    expect(seenBody).not.toMatch(/(?:^|&)payment_method_types(?:%5B|=)/);
    expect(seenBody).toContain("unit_amount%5D=150000");
    expect(seenBody).toContain("currency%5D=zar");
    expect(seenBody).toContain("metadata%5BapplicationId%5D=app_1");
    expect(seenBody).toContain("{CHECKOUT_SESSION_ID}");
    expect(seenBody).not.toContain("%7BCHECKOUT_SESSION_ID%7D");
    expect(session).toEqual({
      id: "cs_test_1",
      clientSecret: "cs_test_secret",
      status: "open",
      paymentStatus: "unpaid",
    });
  });

  it("keeps the Checkout Session placeholder unescaped", () => {
    const body = stripeCheckoutFormBody({ mode: "payment" }, "https://visatop.com/return?session_id={CHECKOUT_SESSION_ID}");
    expect(body).toContain("return_url=https%3A%2F%2Fvisatop.com%2Freturn%3Fsession_id%3D{CHECKOUT_SESSION_ID}");
  });
});
