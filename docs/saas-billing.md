# SaaS signup and billing

## Workspace signup and trial

`POST /api/v1/saas/signup` validates the selected tier and creates the organization, owner identity, credentials, administrator role, role templates, baseline accounting ledgers, inventory location, billing row, and 14-day trial in one MySQL transaction. Organization and identity IDs are UUIDs, matching the application schema. The signup endpoint permits five attempts per hour per source IP; only a SHA-256 hash of the IP is stored in MySQL, so the limiter works across API instances.

Existing organizations are migrated as grandfathered active Pro workspaces. New organizations start in `trial` status. Trial expiry is checked for each organization-scoped API request. Once the trial expires, or billing becomes `past_due` or `cancelled`, business APIs return `SUBSCRIPTION_REQUIRED`; the owner can still view the plan and start checkout.

Member limits are enforced in the member creation transaction: Starter 150, Pro 1,000, Enterprise unlimited. The trial uses the tier selected at signup.

## Paid subscriptions

Safepay-hosted recurring checkout is used for paid plans. The backend stores a unique internal checkout reference before redirecting the browser. The return URL is informational only. Access changes only after a valid HMAC-signed Safepay event. Supported events are `subscription.created`, `subscription.payment.succeeded`, `subscription.payment.failed`, and `subscription.cancelled`. Webhook event IDs are stored for idempotency.

Prices are USD 29, 59, and 119 per month. Create matching recurring USD plans in the Safepay dashboard for each environment and set their plan IDs in the server environment. The owner may select the current trial plan to begin billing that tier.

## Environment setup

Keep all values in the server secret manager or untracked `server/.env`:

```dotenv
SAFEPAY_ENV=sandbox
SAFEPAY_SECRET_KEY=your_sandbox_server_key
SAFEPAY_WEBHOOK_SECRET=your_sandbox_hmac_key
SAFEPAY_PLAN_STARTER=plan_from_sandbox_dashboard
SAFEPAY_PLAN_PRO=plan_from_sandbox_dashboard
SAFEPAY_PLAN_ENTERPRISE=plan_from_sandbox_dashboard
APP_URL=https://your-app.example
```

For production, use `SAFEPAY_ENV=production`, the production API and checkout hosts, production plan IDs, and the production server and webhook keys. `NODE_ENV=production` refuses to create checkout unless `SAFEPAY_ENV=production`. Never reuse sandbox credentials in production.

Configure the public webhook endpoint as:

```text
https://your-api.example/api/v1/saas/webhook
```

Subscribe to the four `subscription.*` events listed above. Do not use a browser redirect as proof of payment. Safepay webhook signatures are checked against the raw request body with HMAC-SHA256 and constant-time comparison.

## Deployment sequence

1. Apply migrations through `021_saas_workspaces.js` before deploying the API. Migration 020 adds billing/rate-limit storage; migration 021 adds the cleaning checklist and trainer plan tables used by the SaaS workspace.
2. Create and verify the three matching Sandbox plans and configure their IDs and Sandbox credentials.
3. Exercise signup, trial access, each plan checkout, successful and failed payment events, duplicate webhook delivery, cancellation, trial expiry, and member-limit boundaries in Sandbox.
4. Finish Safepay merchant onboarding and obtain production keys and plan IDs.
5. Set the production environment variables, deploy behind HTTPS, register the production webhook URL, and confirm the selected webhook events.
6. Complete a low-value live subscription and verify the webhook and resulting tenant access before announcing availability.

Live billing cannot process payments until Safepay approves the merchant account and supplies its production credentials and plan IDs. Missing billing configuration fails closed: checkout returns a service error and never marks an organization paid.

## Current billing behavior

- The initial trial lasts 14 days. Creating checkout charges according to the selected recurring plan; the redirect does not extend the free trial.
- A failed recurring payment immediately sets `past_due` and blocks business APIs until a successful subscription payment webhook arrives.
- A cancellation event blocks business APIs. A later successful payment event can reactivate the subscription.
- Billing management is available through the Gym Hub plan controls. Customer-initiated cancellation, tax calculation, proration, invoices, and payment retry grace periods are not implemented.
