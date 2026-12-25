const { createHmac, randomUUID, timingSafeEqual } = require("node:crypto");
const pool = require("../../db/pool");
const { withTransaction } = require("../../db/transaction");
const { ValidationError, AppError, NotFoundError } = require("../../shared/errors");

const planIds = {
  starter: process.env.SAFEPAY_PLAN_STARTER || "",
  pro: process.env.SAFEPAY_PLAN_PRO || "",
  enterprise: process.env.SAFEPAY_PLAN_ENTERPRISE || "",
};

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new AppError({ status: 503, code: "BILLING_NOT_CONFIGURED", message: "Online billing is not configured yet." });
  return value;
}

function hosts() {
  if (process.env.NODE_ENV === "production" && process.env.SAFEPAY_ENV !== "production") {
    throw new AppError({ status: 503, code: "BILLING_NOT_CONFIGURED", message: "Set SAFEPAY_ENV=production before starting live billing." });
  }
  const live = process.env.SAFEPAY_ENV === "production";
  return {
    api: process.env.SAFEPAY_HOST || (live ? "https://api.getsafepay.com" : "https://sandbox.api.getsafepay.com"),
    checkout: process.env.SAFEPAY_CHECKOUT_HOST || (live ? "https://getsafepay.com" : "https://sandbox.api.getsafepay.com"),
    env: live ? "production" : "sandbox",
  };
}

async function authToken() {
  const { api } = hosts();
  const response = await fetch(`${api}/client/passport/v1/token`, {
    method: "POST",
    headers: { "X-SFPY-MERCHANT-SECRET": requiredEnv("SAFEPAY_SECRET_KEY") },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new AppError({ status: 502, code: "BILLING_PROVIDER_UNAVAILABLE", message: "Could not start secure billing checkout." });
  const body = await response.json();
  if (typeof body?.data !== "string" || !body.data) throw new AppError({ status: 502, code: "BILLING_PROVIDER_INVALID_RESPONSE", message: "Billing provider returned an invalid checkout token." });
  return body.data;
}

async function createCheckout({ organizationId, planId, organizationName }) {
  const providerPlanId = planIds[planId];
  if (!providerPlanId) throw new AppError({ status: 503, code: "BILLING_PLAN_NOT_CONFIGURED", message: "This billing plan is not configured with the payment provider." });
  const reference = randomUUID();
  await withTransaction(async (db) => {
    const result = await db.query("SELECT organization_id FROM organization_saas_billing WHERE organization_id=? FOR UPDATE", [organizationId]);
    if (!result.rows[0]) throw new NotFoundError("Organization billing account not found.");
    await db.query("INSERT INTO saas_billing_checkouts (reference, organization_id, plan_id) VALUES (?, ?, ?)",
      [reference, organizationId, planId]);
    await db.query("UPDATE organization_saas_billing SET pending_plan_id=?, checkout_reference=? WHERE organization_id=?",
      [planId, reference, organizationId]);
  });
  const token = await authToken();
  const { checkout, env } = hosts();
  const appUrl = (process.env.APP_URL || process.env.CLIENT_ORIGIN || "").replace(/\/$/, "");
  if (!/^https:\/\//i.test(appUrl) && process.env.NODE_ENV === "production") {
    throw new AppError({ status: 503, code: "BILLING_NOT_CONFIGURED", message: "An HTTPS APP_URL is required for billing checkout." });
  }
  const success = new URL("/gym-hub", appUrl || "http://localhost:5173");
  success.searchParams.set("status", "returned");
  success.searchParams.set("reference", reference);
  const cancel = new URL("/gym-hub", appUrl || "http://localhost:5173");
  cancel.searchParams.set("status", "cancelled");
  cancel.searchParams.set("reference", reference);
  const url = new URL("/checkout/auth/login", checkout);
  url.searchParams.set("plan_id", providerPlanId);
  url.searchParams.set("auth_token", token);
  url.searchParams.set("env", env);
  url.searchParams.set("redirect_url", success.toString());
  url.searchParams.set("cancel_url", cancel.toString());
  url.searchParams.set("reference", reference);
  url.searchParams.set("customer_name", organizationName);
  return { checkoutUrl: url.toString(), reference };
}

function validSignature(rawBody, signature) {
  if (!Buffer.isBuffer(rawBody) || typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", requiredEnv("SAFEPAY_WEBHOOK_SECRET")).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

async function handleWebhook(rawBody, signature) {
  if (!validSignature(rawBody, signature)) throw new AppError({ status: 401, code: "INVALID_WEBHOOK_SIGNATURE", message: "Invalid payment webhook signature." });
  let event;
  try { event = JSON.parse(rawBody.toString("utf8")); } catch {
    throw new ValidationError({ webhook: ["Invalid payment event payload."] });
  }
  if (typeof event?.id !== "string" || typeof event?.type !== "string") {
    throw new ValidationError({ webhook: ["Payment event is missing its identifiers."] });
  }
  const data = event.data || {};
  return withTransaction(async (db) => {
    try {
      await db.query("INSERT INTO saas_payment_webhook_events (event_id, event_type, payload_json) VALUES (?, ?, ?)",
        [event.id, event.type, JSON.stringify(event)]);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return { duplicate: true };
      throw error;
    }
    if (["subscription.created", "subscription.payment.succeeded", "subscription.payment.failed", "subscription.cancelled"].includes(event.type)) {
      const reference = typeof data.reference === "string" ? data.reference : "";
      if (!reference) throw new ValidationError({ webhook: ["Subscription event has no billing reference."] });
      const checkout = await db.query("SELECT reference, organization_id, plan_id, status, provider_subscription_id FROM saas_billing_checkouts WHERE reference=? FOR UPDATE", [reference]);
      if (!checkout.rows[0]) throw new NotFoundError("Billing reference not found.");
      const billing = checkout.rows[0];
      const organizationId = billing.organization_id;
      if (event.type === "subscription.created") {
        await db.query("UPDATE saas_billing_checkouts SET provider_subscription_id=? WHERE reference=?",
          [data.subscription_id || data.sub_id || null, reference]);
      } else if (event.type === "subscription.payment.succeeded") {
        await db.query("UPDATE saas_billing_checkouts SET status='active', provider_subscription_id=COALESCE(?,provider_subscription_id) WHERE reference=?",
          [data.subscription_id || data.sub_id || null, reference]);
        await db.query(`UPDATE organization_saas_billing SET status='active', plan_id=?,
          pending_plan_id=IF(checkout_reference=?, NULL, pending_plan_id), trial_ends_at=NULL, current_period_end=NULL,
          provider_subscription_id=COALESCE(?, provider_subscription_id) WHERE organization_id=?`,
        [billing.plan_id, reference, data.subscription_id || data.sub_id || null, organizationId]);
      } else if (event.type === "subscription.payment.failed") {
        const subscriptionId = data.subscription_id || data.sub_id || billing.provider_subscription_id;
        await db.query("UPDATE saas_billing_checkouts SET status='failed', provider_subscription_id=COALESCE(?,provider_subscription_id) WHERE reference=?",
          [subscriptionId || null, reference]);
        await db.query(`UPDATE organization_saas_billing SET status='past_due' WHERE organization_id=?
          AND (provider_subscription_id IS NULL OR provider_subscription_id=?)`, [organizationId, subscriptionId || ""]);
      } else {
        const subscriptionId = data.subscription_id || data.sub_id || billing.provider_subscription_id;
        await db.query("UPDATE saas_billing_checkouts SET status='cancelled', provider_subscription_id=COALESCE(?,provider_subscription_id) WHERE reference=?",
          [subscriptionId || null, reference]);
        await db.query(`UPDATE organization_saas_billing SET status='cancelled', pending_plan_id=NULL
          WHERE organization_id=? AND provider_subscription_id=?`, [organizationId, subscriptionId || ""]);
      }
    }
    await db.query("UPDATE saas_payment_webhook_events SET processed_at=CURRENT_TIMESTAMP(3) WHERE event_id=?", [event.id]);
    return { duplicate: false };
  });
}

module.exports = { createCheckout, handleWebhook };
