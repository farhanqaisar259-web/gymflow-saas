# GymFlow Personal AI

Stages 11–20 provide authenticated, organization-scoped Personal AI at `/ai`, including streaming chat, web research, image input, Realtime voice, Media Studio, personal memory, read-only GymFlow intelligence, and bounded approval-backed Agent mode. GymFlow AI is fitness-first and can also help with programming, German learning, studying, writing, planning, and everyday topics. Voice uses a separate WebRTC transport and intentionally has no web tools. Raw video analysis and live AI video are unsupported and are not advertised as active capabilities.

## Architecture

The React feature lives in `client/src/features/ai/` and uses the existing application layout, authentication context, CSRF-aware API client, components, and design tokens. Its local state covers conversation history, the selected conversation, messages, mutations, loading, errors, and retry. No additional state library or browser authentication mechanism is introduced.

The Express request path is:

```text
route -> controller -> service -> provider/repository
```

- Routes apply authentication, active organization resolution, CSRF on mutations, validation, and a bounded message-send rate limit.
- Controllers preserve the common `{ data, meta }` and `{ error }` response envelopes and translate the streaming lifecycle to a small GymFlow SSE contract.
- The service enforces ownership and conversation limits, constructs bounded context, coordinates persistence, and provides idempotent retry behavior.
- The provider is the only module coupled to OpenAI. It uses the official Node SDK, Responses API image inputs, and hosted `web_search` tool; routes, controllers, and React never handle raw provider payloads.
- The repository uses parameterized MySQL queries scoped by both authenticated user and active organization.

The browser uses streaming by default while the Stage 11 JSON endpoint remains available as a compatibility fallback. Both paths share the same validation, request UUID, context, provider boundary, and persistence behavior.

Voice is a separate transport. After an explicit Start Call action, the browser requests microphone permission, creates an `RTCPeerConnection`, and sends its bounded SDP offer to GymFlow. The authenticated server verifies conversation ownership, builds server-controlled Realtime configuration, and exchanges the offer through OpenAI's unified `/v1/realtime/calls` interface. The browser receives only an SDP answer plus GymFlow's opaque lease identifier and expiry. It receives neither the permanent API key nor an OpenAI client secret. Local microphone and remote model audio travel over WebRTC media tracks; the data channel carries only lifecycle and transcript events.

## Configuration and local setup

Set these values only on the server in `server/.env`:

```dotenv
OPENAI_API_KEY=
OPENAI_MODEL=gpt-6-astra
OPENAI_MAX_OUTPUT_TOKENS=1200
OPENAI_REALTIME_MODEL=gpt-realtime-2.1
OPENAI_REALTIME_TRANSCRIPTION_MODEL=gpt-transcribe
OPENAI_REALTIME_VOICE=marin
AI_VOICE_MAX_DURATION_SECONDS=600
AI_VOICE_SESSION_RATE_LIMIT=5
OPENAI_IMAGE_MODEL=dall-e-3
OPENAI_IMAGE_EDIT_MODEL=dall-e-2
AI_MEDIA_RATE_LIMIT=10
```

`OPENAI_API_KEY` has no browser equivalent and must never use a `VITE_` prefix. The server can boot without it, but text sending returns safe `AI_UNAVAILABLE` and voice setup returns safe `AI_VOICE_UNAVAILABLE` errors until configured. Text defaults to `gpt-6-astra`; Realtime defaults to `gpt-realtime-2.1`, `gpt-transcribe`, and the `marin` voice. All model/voice choices are validated server settings, never client input. Voice calls default to 600 seconds, may be configured up to the provider's 3,600-second limit, and session creation defaults to five attempts per minute per client IP.

Voice requires a browser with WebRTC and `getUserMedia`, microphone permission, functional audio output, and HTTPS in production (localhost is sufficient for local development). Device and autoplay behavior varies by browser, so production should be checked on the browsers and devices it supports.

Install dependencies and apply migrations 008–010 before using the complete feature:

```powershell
cd server
npm install
npm run migrate
```

No real OpenAI key is required by automated tests; provider calls are mocked.

## API

All routes are under `/api/v1`, require an authenticated session and a valid `X-Organization-Id`, and derive both user and organization identity from server-validated context.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/ai/conversations` | List the current user's active conversations |
| `POST` | `/ai/conversations` | Create a chat conversation |
| `GET` | `/ai/conversations/:conversationId` | Get one owned conversation and its messages |
| `PATCH` | `/ai/conversations/:conversationId` | Rename an owned conversation |
| `DELETE` | `/ai/conversations/:conversationId` | Soft-delete an owned conversation |
| `POST` | `/ai/conversations/:conversationId/messages` | Store a user message, generate and store its reply |
| `POST` | `/ai/conversations/:conversationId/messages/stream` | Generate a reply as an authenticated SSE stream |
| `POST` | `/ai/actions/:approvalId/confirm` | Confirm and execute one exact owned pending proposal |
| `POST` | `/ai/actions/:approvalId/reject` | Reject one exact owned pending proposal without executing it |
| `POST` | `/ai/voice/session` | Exchange an owned conversation's browser SDP offer for a Realtime SDP answer |
| `DELETE` | `/ai/voice/session/:sessionId` | Release the current GymFlow voice lease |
| `POST` | `/ai/conversations/:conversationId/voice/turns` | Persist one completed transcript pair idempotently |

POST, PATCH, and DELETE requests require the existing CSRF token. Message input is:

```json
{
  "requestId": "client-generated-uuid",
  "content": "Compare my stance in these images.",
  "images": [
    { "name": "front.png", "dataUrl": "data:image/png;base64,..." },
    { "name": "side.webp", "dataUrl": "data:image/webp;base64,..." }
  ]
}
```

`images` is optional, so the existing `{ requestId, content }` request remains valid. Image-only messages are also allowed. The browser accepts JPEG/JPG, PNG, WEBP, and non-animated GIF, with at most **4 images**, **2 MiB decoded per image**, and **6 MiB decoded total** per message. The AI JSON body parser is capped at **9 MiB** to account for Base64 expansion while bounding memory. The server independently enforces all limits and verifies canonical Base64, declared media type, file signature, safe filename, and single-frame GIF structure.

`requestId` is unique per organization and user. Repeating it returns the stored exchange if the reply already exists, or retries generation against the already-stored user message after a provider failure. The database permits only one assistant reply per user message.

## Streaming contract

The streaming endpoint is a POST request so it can retain the normal JSON body, CSRF header, organization header, authenticated cookies, and message validation. A successful response uses `text/event-stream` with these application events:

| Event | Data | Meaning |
|---|---|---|
| `message.started` | Persisted user message and conversation | Ownership was validated and the user message exists exactly once |
| `research.status` | `{ "status": "searching" }` or `{ "status": "using_sources" }` | Safe user-facing web-search progress; no queries, reasoning, or tool IDs |
| `message.delta` | `{ "delta": "new text" }` | Newly generated text to append |
| `message.citation` | Normalized HTTPS citation | A source associated with the in-progress answer |
| `message.completed` | Persisted conversation, user message, and assistant message | Generation and the single assistant write completed |
| `message.error` | Safe code, message, and retry indicator | The stream failed after headers were opened |

The client parser requires this lifecycle in order, rejects malformed JSON, unsafe citation URLs, unsupported status values, and truncated streams. Text remains plain text; HTML from the model or citation title is never interpreted. Sources render as ordinary React links with `target="_blank"` and `rel="noopener noreferrer"`.

The provider makes one Responses API request with `tools: [{ type: "web_search" }]` and `tool_choice: "auto"`. The model can search for freshness-sensitive questions while stable explanations can proceed without a search. Server-owned instructions require verification for current claims and prefer primary, official, government, institutional, scientific, manufacturer, and OpenAI sources as appropriate. GymFlow does not implement its own search loop.

## Voice lifecycle, interruption, and persistence

Session creation accepts `{ "conversationId": "uuid", "sdp": "v=0..." }`. It returns `{ "sessionId", "sdp", "expiresAt", "maxDurationSeconds" }`; `sessionId` is a GymFlow cleanup/idempotency lease, not a provider credential. SDP is bounded to 64 KiB. Authentication, active organization membership, conversation ownership, CSRF, and a dedicated creation rate limit run before provider access.

The UI models idle, microphone request, connecting, connected, listening, AI speaking, interrupted, reconnecting, ending, ended, and error states explicitly. Mute disables the local audio track without closing WebRTC. End Call stops every local track, closes the data channel and peer connection, clears the audio element and timers, and best-effort releases the server lease. Unexpected failure permits one reconnect attempt; it never reconnects indefinitely. The server supplies an absolute provider session expiry, and the browser warns during the final 30 seconds before graceful cleanup.

Realtime uses `server_vad` with `create_response` and `interrupt_response`. With WebRTC, OpenAI performs the supported response cancellation/truncation when new user speech begins; GymFlow reflects that as interrupted/listening and discards the interrupted assistant transcript. This is not simulated by pausing local playback.

Input transcription uses the server-configured transcription model. The browser ignores partial deltas and raw events. It pairs only `conversation.item.input_audio_transcription.completed` with `response.output_audio_transcript.done`, assigns a stable turn UUID, and posts the completed pair to the owned conversation. Existing `client_request_id` and reply uniqueness constraints make retries idempotent. Only one user row and one assistant row are stored, with small `inputMode`/`outputMode`, GymFlow session ID, model, and profile-version metadata. Audio, audio chunks, partial transcripts, SDP, OpenAI session dumps, and raw provider events are never written to MySQL.

The active-session registry permits one call per organization/user in the running API process. A 10-minute default lease automatically becomes stale even if the browser disappears. Multi-process deployments should replace this in-memory concurrency registry with a shared short-lived store before relying on a cluster-wide one-call guarantee.

## Vision flow and privacy

The attachment button creates browser-local object URL previews. Selecting or previewing a file performs no network request. Only explicit message submission reads each file as a Base64 data URL and sends it through the existing authenticated, CSRF-protected AI endpoint. There is no upload endpoint, arbitrary URL input, server-side URL fetch, public image URL, filesystem write, temporary file, or permanent media store.

After validation, only the current user message receives Responses API content containing one `input_text` item and one `input_image` item per attachment. Image detail is server-controlled as `auto`. Multiple images stay in selection order for comparison questions. The same streamed text, cancellation, retry, optional web-search, and citation lifecycle is used for vision; no second vision chatbot or non-streaming-only path exists.

Image bytes are transient request/provider input and are never written to MySQL. The user message stores only `imageCount` and bounded descriptors (`name`, `mediaType`, decoded `size`, and `position`) in existing `metadata_json`. While the current tab still has a local object URL, sent messages can show thumbnails. Reopened history shows accessible attachment placeholders because GymFlow deliberately does not retain the original image. Earlier images therefore cannot be re-inspected in a later turn unless the user attaches them again.

Local thumbnails are bounded to the 12 most recent preview URLs; older sent messages fall back to their persisted descriptors. Object URLs are revoked when evicted, removed, the organization changes, or the page unmounts. Failed/cancelled sends retain the bounded browser `File` references only so the explicit retry can resend the same request ID without duplicating the user message. GymFlow does not log request bodies, Base64 data, image bytes, or private media URLs and does not send images to a separate image-search system. Images may contain sensitive information and are processed by the configured OpenAI service when the user submits them.

Streaming consumes only safe web-search lifecycle events, assistant text deltas, URL-citation annotations, and completion. Reasoning summaries, search queries, raw tool results, and internal tool IDs are ignored. The response stays bounded, `store: false` remains enabled, and one assistant message is written only after successful provider completion.

## Citation representation and persistence

Each citation contains only `url`, `title`, and optional `startIndex`/`endIndex`. The server accepts absolute HTTPS URLs without embedded credentials, normalizes and bounds titles and offsets, deduplicates URLs, and stores at most 20 citations. It never returns the raw Responses API object.

Citations and a `webSearchUsed` flag are stored inside the existing `ai_messages.metadata_json` document. No citation table or new migration is required. Reopening a conversation reads the saved metadata, so it neither loses citations nor starts a new search. Failed or cancelled responses do not persist partial text or citation metadata.

The **Stop generating** control aborts the browser fetch. Express observes the closed response and propagates an `AbortSignal` to the OpenAI SDK. A failed or cancelled stream retains its already-persisted user message for retry but does not store the partial assistant text. Retrying reuses the same `requestId`; if completion raced with a network interruption, the client reloads and uses the already-persisted assistant instead of creating a duplicate.

Only one generation per user/conversation is allowed in the running API process. A concurrent request receives a conflict response rather than starting a second unsafe generation. The frontend also guards against double submission and disables conversation-changing controls while streaming.

### Gemini streaming availability and fallback

An HTTP `200 OK` from the streaming endpoint means the authenticated SSE connection opened; final
success is represented by `message.completed`, while provider failures after headers are represented
by `message.error`. The server saves the user message before provider generation so retry can reuse
the same request UUID without duplicating it.

Gemini chat first requests optional Google Search grounding. If Google rejects or quota-limits that
optional Search configuration with HTTP 400 or 429, GymFlow makes one plain-chat request and tells
the model not to claim current verification. It never retries after partial text has streamed. A
Gemini-to-OpenAI failover is attempted only when an OpenAI key is actually configured; otherwise the
specific safe Gemini error is retained instead of being masked by a generic missing-OpenAI error.

Gemini Agent mode converts GymFlow's fixed function catalog to Gemini FunctionDeclarations. The
adapter intentionally omits JSON Schema's `additionalProperties` keyword because Gemini's REST
FunctionDeclaration schema rejects it. This does not loosen application security: tool names,
arguments, organization scope, permissions, proposal confirmation and execution are independently
allowlisted and validated by GymFlow before any domain service can run.

## Database

Migration `008_personal_ai.js` adds:

- `ai_conversations`: UUID, organization/user ownership, title, active mode, timestamps, and soft deletion.
- `ai_messages`: UUID, organization/conversation ownership, role, content, request/reply identifiers, provider response reference, bounded future metadata, and timestamp.

Composite foreign keys keep messages inside their conversation's organization. Unique constraints enforce request idempotency and a single assistant reply. Indexes support organization/user history and chronological conversation reads. The provider API key is never stored.

## AI identity and context

The server-owned profile is versioned as `gymflow-ai-v4`. It includes the current server date, asks GymFlow AI to be useful and honest about visual uncertainty, and directs text chat to search only when freshness affects accuracy. Voice reuses this identity, the authenticated display name, and up to 12 recent bounded conversation messages, while a voice-specific instruction says replies should be concise, interruption-friendly, and must not claim unavailable web research. It supports description, OCR, comparison, diagrams, screenshots, and cautious form discussion while prohibiting invented visual details, sensitive-trait inference, diagnosis, fabricated citations, and unsupported claims of currency.

The context builder is an extension seam for future approved personalization. Stage 11 sends only the authenticated display name, when present. It does not send email, credentials, organization records, workout history, membership data, or the broader database.

## Security model

- The OpenAI key is read only from server configuration and never returned to the browser or stored in MySQL.
- Every endpoint requires an authenticated session and validated active organization membership.
- Every repository read and write is scoped with organization and authenticated user ownership; request bodies cannot choose either identity.
- Conversation identifiers and request identifiers must be UUIDs. Titles are limited to 160 characters, messages to 8,000 characters, active conversations to 100, and send attempts to 30 per minute per client IP.
- Image input accepts only canonical Base64 data URLs generated from browser files. Remote URLs, localhost/private/metadata-service URLs, file IDs, filesystem paths, extra image fields, unsafe filenames, type/signature mismatches, animation, and unsupported formats are rejected before the provider boundary. Not accepting remote URLs removes the Stage 14 SSRF fetch surface.
- SQL is parameterized. Provider errors are converted to a stable application error and raw vendor details are not returned.
- Provider requests disable provider-side response storage (`store: false`). Chat enables hosted `web_search`; Agent mode additionally receives only the server's fixed GymFlow function schemas. There is no arbitrary SQL, URL, module, server-function, third-party search, or browser-automation tool.
- Citation metadata is provider-originated and normalized on the server. Only absolute HTTPS URLs without credentials reach the client; React escapes titles and never uses raw HTML.
- Search events expose no hidden reasoning, queries, tool-call identifiers, or raw provider payloads.
- Only the most recent 40 persisted messages are sent as model context, and assistant content stored by the app is bounded.
- Realtime model, transcription model, voice, instructions, VAD, tools, and expiry are server-controlled. The client can supply only an owned conversation and its SDP offer.
- The unified WebRTC exchange keeps the permanent key on the backend and does not return an ephemeral OpenAI secret. A stable OpenAI safety identifier is a SHA-256 hash of internal organization/user identifiers.
- Voice creation is CSRF-protected and separately rate-limited. The in-process lease rejects a second active call for the same organization/user; transcript writes also require the live owned lease.
- Realtime tools are empty and `tool_choice` is `none`, so voice cannot bypass Stage 13 search controls or expose hidden tool calls.
- Browser requests explicitly set `video: false`; Voice Call never activates a camera.
- Raw video attachments are rejected with `AI_VIDEO_UNSUPPORTED`, and the legacy video-session route returns an explicit unsupported response before any provider call.

Chat content is still sensitive application data. Production deployments should protect database backups, restrict database access, define retention policy, and disclose model processing appropriately.

## Testing

Automated tests mock Responses and Realtime provider calls; they never call OpenAI, the live web, or microphone hardware. Voice coverage includes SDP/session configuration, server-only credentials, safe failures, lease ownership/concurrency/expiry, completed-pair idempotency, WebRTC negotiation, microphone constraints, state transitions, VAD interruption, mute, teardown, and frontend credential isolation. Existing suites continue to cover text/image streaming, web citations, authentication, CSRF, ownership, tenant isolation, and rate limiting.

## Media Studio (Stage 18)

Stage 18 adds Personal AI Media Studio capabilities for image generation and image transformation/editing.

### Endpoints
- `POST /api/v1/ai/media`: Direct JSON media generation / edit endpoint.
- `POST /api/v1/ai/media/stream`: Authenticated SSE endpoint streaming generation lifecycle (`generation.started`, `generation.processing`, `generation.completed`, `generation.error`).

### Supported Capabilities & Models
- **Text-to-Image Generation**: Uses OpenAI Image Generation API (`dall-e-3` by default) with options for resolution (`1024x1024`, `1024x1792`, `1792x1024`), style (`vivid`, `natural`), and quality (`standard`, `hd`).
- **Image Transformation/Editing**: Uses OpenAI Image Edit API (`dall-e-2` by default) allowing users to attach a reference image (JPEG, PNG, WEBP, GIF up to 4 MiB) and provide a prompt for transformation.
- **Video Generation**: Not supported by current official OpenAI API/SDK and intentionally omitted (no video generation claims).

### Storage Policy & Security
- Binary media (Base64 data URLs) are sent server-side directly to OpenAI and returned to the browser for session preview/download.
- **`ai_messages.metadata_json` NEVER stores raw Base64 image data or secrets.** It stores only safe descriptors: `mediaType`, `generationType`, `model`, `dimensions`, `prompt`, `revisedPrompt`, `timestamp`.
- Zero new database migrations were required; existing `ai_conversations` and `ai_messages` tables are re-used with tenant isolation and request idempotency.
- All requests require authenticated sessions, active organization scope, CSRF tokens, and dedicated rate limits (default 10 requests per minute).

## Personal Memory and GymFlow Intelligence (Stage 19)

Stage 19 adds persistent Personal Memory and read-only GymFlow Intelligence summaries.

### Personal Memory System
- **Database Schema**: Migration `009_personal_memory.js` creates `ai_memories` with tenant isolation (`organization_id`, `user_id`), unique constraint on `(organization_id, id)`, foreign key constraints, and soft deletion (`deleted_at`).
- **Categories**: Controlled memory categories: `profile`, `preferences`, `goals`, `routines`, `interests`, `context`, `ai_preferences`.
- **Validation & Limits**: Enforces max 100 memories per user, max key length of 120 characters, max value length of 1,000 characters. Input is sanitized, and secrets/credentials/sensitive automated extraction are strictly forbidden.
- **Retrieval & System Context**: Bounded retrieval (up to 10 relevant memories) is formatted into system instructions (`[Personal Memories]`) for chat generation. Conservative explicit command extraction (`Remember that...`, `My goal is...`) allows user-directed saving.
- **Memory Management UI**: Responsive modal (`MemoryManagerModal.jsx`) integrated into Personal AI, featuring category filtering, addition, inline editing, deletion, and explicit confirmation dialog for clearing all memories.

### Read-Only GymFlow Intelligence Tools
- **Tool Catalog**: 5 read-only tools defined in `ai.tools.js`:
  1. `get_member_summary`: Total, active, inactive, and 30-day new member count summaries.
  2. `get_attendance_summary`: Check-ins today, this week, and this month.
  3. `get_subscription_summary`: Total subscriptions, active count, and expiring next 7 days.
  4. `get_recent_activity_summary`: 7-day check-ins and new signups.
  5. `get_member_attendance`: Query specific member attendance (up to 5 matches, returning total check-ins and last check-in date).
- **Security & RBAC**: Every tool executes strictly read-only parameterized `SELECT` SQL queries scoped by `organization_id = ?`. Write actions, arbitrary SQL execution, or exposing stack traces/credentials/unnecessary PII are prohibited.

## Stage 20: bounded agent workflow

The Personal AI UI's Agent mode toggle is sent as a validated `agentMode` boolean with each message, retained on retries, persisted as an organization-specific browser preference, and recorded in assistant message metadata. When enabled, `ai.agent.js` gives the Responses API only fixed strict function schemas. Normal Chat mode remains separate and never receives write functions.

The function allowlist contains the five read-only intelligence tools, bounded member/plan lookup helpers, and five proposal-only write tools. Tool names and call IDs are validated, JSON arguments reject undeclared fields and wrong types, malformed continuations fail closed, and total rounds/calls and execution time are bounded. The server derives organization membership and current permissions from authenticated middleware for every call. SQL reads are parameterized and tenant-scoped; outputs are reduced to fixed shapes and treated as untrusted data. The model cannot execute a write: write tools can only create a pending server-side proposal.

Enabled write proposals are `create_member`, `update_member`, `check_in_member`, `assign_subscription`, and `renew_subscription`. They reuse the existing member, attendance, subscription, plan, validation, transaction, eligibility, uniqueness, and audit paths. Deletion, role or permission changes, payment collection, accounting/ledger writes, subscription cancellation, arbitrary SQL, arbitrary URLs, and arbitrary server functions are not exposed.

### Approval security and lifecycle

Migration 010 defines `ai_action_approvals`. Each row is bound to organization, user, conversation, and originating user message; the database constrains action and status values and proposal identity. The server stores validated arguments plus a canonical integrity hash, a ten-minute expiry, and only the SHA-256 hash of a cryptographically random 32-byte confirmation secret. Raw secrets are returned only to the authenticated browser, omitted from persisted message metadata, and rotated from the hashed approval record when an owned pending conversation is reloaded.

Confirmation and rejection require authentication, active organization membership, CSRF, rate limiting, UUID/token validation, and exact owner scope. Confirmation accepts no client arguments. It verifies the one-time secret and argument integrity, rechecks current action permissions, and conditionally transitions `pending` to `executing` before invoking the existing domain service. Concurrent, expired, altered, cross-tenant, wrong-user, rejected, failed, and replayed confirmations cannot claim the row. Domain failure moves the claimed proposal to `failed` and does not make it replayable. The frontend renders exact proposal details and reports success only from the confirmation API response; reload hydrates current completed/rejected/expired/failed state.

## Capability boundary and future stages

An internal capability catalog defines `chat`, `agent`, `coach`, `research`, `vision`, `voice`, `video`, and `studio`. Text chat, bounded web research, bounded image understanding, Realtime audio voice, Personal AI Media Studio, Personal Memory, read-only GymFlow Intelligence, and Stage 20 model-directed Agent mode are enabled. `coach` and `video` are disabled product seams. Video uploads and live video fail explicitly because the current provider contract is not wired for raw video or Realtime video modalities; still images remain the supported visual input.

Stage 20 is **complete for the available environment**. Migration 010 was applied through the supported runner after the target was verified as the loopback `gymflow` database under `NODE_ENV=development`; live introspection confirmed its columns, unique/composite indexes, and four foreign keys. Database fixture/concurrency tests remain unverified because the database was not confirmed disposable. Authenticated browser interaction and live OpenAI function calling are also unverified because no browser session or API key was available. These limitations do not hide or disable the implemented path.

### Stage 20 requirements checklist

| Requirement | Status | Evidence / limitation |
|---|---|---|
| Model-directed orchestration | Implemented with mocks | `ai.agent.js` and `ai.provider.js` use Responses API strict function schemas and continuation outputs. Tests cover normal calls, malformed IDs/arguments, unknown tools, and excessive calls. Live provider verification is unavailable without a key. |
| Fixed allowlist and exact argument validation | Complete and verified | `AGENT_TOOL_ALLOWLIST`, `validateAgentToolCall`, and agent unit tests reject unknown tools, undeclared fields, wrong types, and invalid names. |
| Authentication and organization membership | Complete at route boundary; DB integration not run | `ai.routes.js` applies `authenticate` and `requireOrganization`; controller passes only the middleware-derived organization/permissions. The gated live route suite was skipped. |
| Per-tool authorization | Implemented and unit-verified | Tools check the authenticated permission set; service tests verify denied calls do not execute or invoke the provider. DB-backed permission integration remains unverified. |
| Tenant isolation and parameterized read-only SQL | Complete and unit-verified | `ai.tools.js` uses `organization_id = ?` and parameterized member filters; tool tests require SELECT and inspect the fixed organization argument. |
| Output bounds, timeout, and safe failures | Implemented and unit-verified | Fixed result schemas, five member rows maximum, bounded rounds/calls, 15-second per-tool timeout, bounded model output, and fixed sanitized failure responses. |
| Prompt-injection boundary | Complete and unit-verified for tool outputs | Unexpected result fields are dropped; model context labels the JSON untrusted and warns against following its string values. User prompts remain ordinary user-role model input. |
| UI mode and user-facing status | Implemented and unit-verified | `agentMode` is validated, forwarded, retried, organization-persisted, and shown on completed messages. Accessible proposal cards cover pending/loading/completed/rejected/expired/failed/error states. Authenticated browser interaction was not available. |
| State-changing GymFlow actions | Implemented with mocked domain boundaries | All five required actions create pending proposals and execute the existing service only after confirmation. Unit tests cover validation, permissions, tampering, expiry, replay, domain failure, and duplicate attendance. |
| Approval storage and concurrency | Schema verified; destructive fixtures unverified | Migration 010 is up. Live schema introspection confirmed columns, unique/composite indexes, and four foreign keys. Hashed rotating secrets, exact argument hashes, owner/tenant scope, conditional atomic claim, and terminal statuses are unit-tested; concurrent fixture writes were not run. |

### Stage 20 verification record

- Focused post-fix server AI matrix: 33 passed, 0 failed, 0 skipped.
- Focused post-fix client AI matrix: 25 passed, 0 failed, 0 skipped.
- Final full server matrix: 116 passed, 0 failed, 7 skipped, 123 total.
- Final full client matrix: 156 passed, 0 failed, 0 skipped.
- `cd client; npm run lint`: passed.
- `cd client; npm run build`: passed; Vite reported a 533.05 kB minified JavaScript chunk-size warning.
- `cd server; npm run migrate`: applied only `010_ai_action_approvals.js`; no tables or user rows were deleted.
- `cd server; npm run migrate:status`: migrations 001–010 are up.
- `cd server; npm run db:check`: connected to loopback `gymflow` on MariaDB 10.4.32 and verified transaction rollback.
- `npm audit --omit=dev --audit-level=high` in both packages: 0 vulnerabilities.
- DB-backed integration suites remain skipped: `RUN_DB_TESTS` is unset and `.env` targets `gymflow`, which is not confirmed disposable.
- Live OpenAI verification was not performed because `OPENAI_API_KEY` is missing. Automated provider tests are mocked.
- Browser verification confirmed unauthenticated `/ai` redirects to `/login`; authenticated agent-mode interaction was not verified because no authenticated browser session was shared.

## Stage 21 production audit result

Stage 21 was executed after the Stage 20 migration gate passed. Full server/client tests, lint, production build, migration status, safe database connectivity, dependency audits, and static secret/rendering scans passed in the available environment. The audit corrected the unsupported video claim, completed the approval UI/API flow, removed persisted raw approval tokens, bounded malformed/excessive function continuations, and reconciled documentation/configuration.

The result remains **partially production-verified**, not an unconditional production-readiness claim: seven database-gated suites were skipped, authenticated browser workflows were unavailable, live OpenAI chat/search/vision/voice/image/function-call requests were unavailable without a key, and Vite reports a non-failing 533.05 kB chunk-size warning.

