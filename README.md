# BillionSend Node.js SDK

The official Node.js and TypeScript client for the [BillionSend](https://billionsend.com) email API: send email, run inboxes for people and agents, stream inbox events, verify webhooks, and manage domains, contacts and broadcasts.

- A method for each of the 243 operations of the BillionSend API, typed from a snapshot of its OpenAPI document (see [API coverage](#api-coverage)).
- Results as `{ data, error, headers }`: methods never throw. Errors are classes you can tell apart with `instanceof`.
- Safe sends: every send carries an `Idempotency-Key`, so retries after a timeout never send twice.
- Async iterators for every list and for live inbox events, with automatic resume.
- ES modules and CommonJS, with types for both. No runtime dependencies. Node.js 18 or later (any runtime with `fetch` works); the CI runs the tests on Node.js 22 and 24 and the built package on 18, 20, 22 and 24.

Documentation: [billionsend.com/docs](https://billionsend.com/docs) · SDK guide: [billionsend.com/docs/sdks/node](https://billionsend.com/docs/sdks/node) · Source: [github.com/billionsend/billionsend-node](https://github.com/billionsend/billionsend-node)

## Install

```bash
npm install @billionsend/node
# or: pnpm add @billionsend/node / yarn add @billionsend/node
```

## Authentication

Create an API key on the dashboard (it starts with `bs_`) and pass it to the client, or set `BILLIONSEND_API_KEY`:

```ts
import { BillionSend } from "@billionsend/node";

const bs = new BillionSend("bs_..."); // or: new BillionSend() with BILLIONSEND_API_KEY set
```

CommonJS works the same way: `const { BillionSend } = require("@billionsend/node");`. A key restricted to one inbox is what an agent should hold; see [API keys](https://billionsend.com/docs/api-keys).

## Send an email

```ts
const { data, error } = await bs.emails.send({
  from: "Acme <hello@acme.dev>",
  to: ["success@simulator.amazonses.com"],
  subject: "Welcome to Acme",
  html: "<p>Glad you are here.</p>",
});

if (error) {
  console.error(error.statusCode, error.name, error.message, error.requestId);
} else {
  console.log("queued", data.id);
}
```

**Idempotency.** The sending operations (`emails.send`, `emails.batch`, `events.send`, `emails.receiving.reply` / `forward`, `inboxes.send`, `inboxes.drafts.send`, `inboxes.threads.emails.reply` / `forward`) always send an `Idempotency-Key` header. Without your own, each call gets a new random key and that call's retries reuse it, so a retry after a timeout cannot send twice. Pass your own key to make a send safe across calls and processes too; a repeat with the same key and payload returns the first result:

```ts
await bs.emails.send(message, { idempotencyKey: `welcome/${user.id}` });
```

**Retries.** Failures worth retrying are retried up to `maxRetries` times (default 2): `429`, `5xx`, timeouts and network errors, and the `409 concurrent_idempotent_requests` the API answers while the first attempt with the same key is still running. A `429` is retried for every request, because the API answers it before it writes anything; the other failures (`5xx`, timeouts, network errors, the `409`) only for requests safe to repeat: `GET`, `PUT`, `DELETE` and the sending operations above (a logo upload, although a `PUT`, is not repeated after them). The client waits as `retry-after` asks, or backs off exponentially (0.5 s, 1 s, 2 s … up to 8 s, with jitter); a `retry-after` over a minute is not waited for, and the error comes back instead.

```ts
const bs = new BillionSend({ apiKey: "bs_...", maxRetries: 4 });
await bs.emails.send(message, { maxRetries: 0 }); // per call
```

## Errors

Every method resolves to one of:

```ts
{ data: T, error: null, headers }
{ data: null, error: BillionSendError, headers }
```

`error` is an instance of a class for its kind, all subclasses of `BillionSendError` (itself an `Error`):

| Class | When |
| --- | --- |
| `ValidationError` | `400`, `422`: the request is invalid |
| `AuthenticationError` | `401`, or no API key configured (`name: "missing_api_key"`, no request made) |
| `PermissionDeniedError` | `403`: the key, its scope, your role or your plan does not allow it |
| `NotFoundError` | `404` |
| `ConflictError` | `409`, such as an idempotency key reused with a different payload |
| `RateLimitError` | `429`; `retryAfter` holds the server's hint in seconds |
| `APIError` | `5xx`; `retryAfter` holds the server's hint in seconds, `null` without one |
| `APIConnectionError` | no answer: DNS, connection or TLS failure (`statusCode` is `null`) |
| `APITimeoutError` | the request timed out (a subclass of `APIConnectionError`) |

Any other status (such as `402` or `413`) comes back as a plain `BillionSendError` with its `statusCode`, and so does a call that could not be sent at all, with no request made and no retry: `name: "invalid_header"` for a header value HTTP cannot carry (only printable ASCII; the message names the header, never its value), and `application_error` for a path parameter that is empty, `.` or `..`, or for a call aborted through its `signal`. `WebhookVerificationError` (below) is a `BillionSendError` too.

Each carries `statusCode`, `name` (the API's error name, such as `validation_error`; `application_error` when the API sent none), `message` and `requestId`, the answer's `x-request-id`: the same id the request has on the dashboard's Logs page, so quote it when you ask about a request.

```ts
import { NotFoundError, RateLimitError } from "@billionsend/node";

const { data, error } = await bs.emails.get(id);
if (error instanceof NotFoundError) return null;
if (error instanceof RateLimitError) console.log("retry in", error.retryAfter, "s");
else if (error) throw error;
```

The iterators (`listAll`, `searchAll`, event streams) cannot return a result per item, so they throw the same error instances.

## Pagination

List methods take the API's cursor parameters (`limit`, `after`, `before`) and return one page. Every cursor list also has an async iterator that fetches pages as you go:

```ts
for await (const contact of bs.contacts.listAll({ limit: 100 })) {
  console.log(contact.email);
}
```

Thread search has `searchAll`, and the two broadcast lists `broadcasts.recipientsAll` and `broadcasts.clickedLinksAll`. Starting with `before` walks backward. `paginate(fetchPage)` builds the same iterator over any page fetcher.

## An agent's inbox: wait, read, reply

An agent holds a key restricted to its inbox, waits for new mail on the live event stream, reads it, and replies in the thread:

```ts
const inboxId = "support@acme.dev"; // an inbox id or its address

const opened = await bs.inboxes.events.streamInbox(inboxId, { types: "inbox.email.received" });
if (opened.error) throw opened.error;

for await (const item of opened.data) {
  if (item.event === "stream.gap") {
    // Resumed from too far back: events may be missing. Re-read the threads.
    continue;
  }
  // `types` does not filter `inbox.deleted` and `inbox.expired`: they always arrive, without a thread.
  if (item.event !== "inbox.email.received") continue;
  const { thread_id, email_id } = item.data.data;
  if (!thread_id || !email_id) continue;

  const email = await bs.inboxes.threads.emails.get(inboxId, thread_id, email_id);
  if (email.error) throw email.error;

  const answer = await draftAnswer(email.data.subject, email.data.text); // your model
  const sent = await bs.inboxes.threads.emails.reply(
    inboxId,
    thread_id,
    email_id,
    { text: answer },
    { idempotencyKey: `reply/${email_id}` }, // a replayed event cannot reply twice
  );
  if (sent.error) throw sent.error;
}
```

Waiting for a sign-in code sent to the inbox:

```ts
const { data: code } = await bs.inboxes.codes.latest("support@acme.dev", { from: "example.com", wait: 30 });
```

## Live events

`bs.inboxes.events.stream()` streams every inbox event of the team (it needs a team-wide key); `bs.inboxes.events.streamInbox(inbox)` streams one inbox. Both resolve once the stream is open (or with the error that refused it) and give an async iterator of typed events:

- `InboxStreamEvent`: `{ id, event, data }`, where `event` is the webhook event name (`inbox.email.received`, `inbox.thread.created`, `inbox.draft.sent`, `email.received`, …) and `data` is `{ type, created_at, inbox_id, data }`, the webhook payload's metadata with the ids to read next (`thread_id`, `email_id`, `draft_id`).
- `StreamGapEvent`: `{ id: null, event: "stream.gap", data: { reason } }` when the stream resumed from further back than the server keeps (24 hours): events may be missing, so read the lists again. One stream hands it out once per position.

When the connection drops (the server also closes every stream about every ten minutes), the stream reconnects with `Last-Event-ID` and replays what it missed before the live events. A connection that delivers nothing, not even the server's keep-alive comment (sent every 15 seconds), for `idleTimeoutMs` (default 45 seconds, `0` turns it off) counts as dropped, so a connection that died silently cannot hang the loop. `maxReconnects` (default 5) bounds the reconnects that fail in a row; one that opens the stream resets the count. A reconnect the API refuses with a `Retry-After` waits that long (longer than 60 seconds: that error is thrown at once). When the reconnects run out, the last one's error is thrown: the API's answer as its own class (`RateLimitError`, `APIError`), or an `APIConnectionError` when the API could not be reached; a refusal a retry cannot fix (a revoked key) is thrown at once. One inbox's stream ends after that inbox's `inbox.deleted` or `inbox.expired`. Streams are capped per key and per team: one opened over the cap resolves to a `RateLimitError` (`too_many_streams`).

```ts
const opened = await bs.inboxes.events.stream({ types: "inbox.email.received,inbox.thread.created" }, {
  lastEventId: saved, // resume where a previous run stopped
});
if (opened.error) throw opened.error;
for await (const item of opened.data) {
  saved = opened.data.lastEventId ?? undefined;
  // break, or opened.data.close(), ends the stream
}
```

## Verify webhooks

Every webhook delivery is signed with the endpoint's `whsec_` secret (shown when you create the endpoint, and by `webhooks.rotateSigningSecret`). `verifyWebhook` checks the signature and the timestamp (within 5 minutes by default, so a captured delivery cannot be replayed) and returns the parsed event; anything wrong throws a `WebhookVerificationError`. Pass the body exactly as it arrived, before any JSON parsing:

```ts
import express from "express";
import { verifyWebhook, WebhookVerificationError } from "@billionsend/node";

const app = express();

app.post("/webhooks/billionsend", express.raw({ type: "application/json" }), async (req, res) => {
  try {
    const event = await verifyWebhook(req.body, req.headers, process.env.BILLIONSEND_WEBHOOK_SECRET!);
    if (event.type === "email.bounced") {
      // ...
    }
    res.sendStatus(204);
  } catch (error) {
    if (error instanceof WebhookVerificationError) return res.sendStatus(400);
    throw error;
  }
});
```

With the Fetch API (Next.js route handlers, Hono, Bun, Deno, workers) it is `await verifyWebhook(await request.text(), request.headers, secret)`. During a secret rotation a delivery carries a signature for each live secret, and either secret verifies it. The fourth argument takes `{ tolerance }` (seconds, default 300) to change how far the timestamp may be from now.

Deliveries come from `51.161.117.92` with the user agent `BillionSend-Webhooks/1.0 (+https://billionsend.com/docs/concepts/webhooks)`; when the receiving end sits behind a WAF or Cloudflare, allow them as the [webhooks guide](https://billionsend.com/docs/concepts/webhooks) describes.

## Import contacts from a CSV

`contacts.imports.create` uploads a CSV (a string, a `Blob` or a `File`) and imports it in the background; poll the import for its `status` and `counts`. `column_map`, `segments` and `topics` are objects here; the SDK sends them as the JSON text the endpoint expects.

```ts
const started = await bs.contacts.imports.create({
  file: csvText, // "Email,First Name\nana@acme.dev,Ana\n"
  column_map: { email: "Email", first_name: "First Name" },
  on_conflict: "skip",
});
if (started.error) throw started.error;

const done = await bs.contacts.imports.get(started.data.id); // status: queued, in_progress, completed or failed
```

## Brand and logos

`brand` is the team's default look for the pages recipients see (`get`, `update`, `logo`); a domain can set its own on `domains.update({ unsubscribe_page })` and `domains.unsubscribePage.logo`. A logo is a PNG, JPEG or WebP of at most 2 MiB: pass a `Blob` / `File` or its bytes (the file name and content type come from the `File` or the bytes, or from `filename` / `contentType`). `logo_url` is `null` while none is uploaded; `powered_by_effective` tells whether recipients really see "Powered by" (a Free plan always does).

```ts
const logo = new Blob([await readFile("logo.png")], { type: "image/png" });
await bs.brand.logo.upload({ file: logo });
await bs.brand.update({ accent_color: "#2B44FF", font: "serif", show_topics: true });

await bs.domains.unsubscribePage.logo.upload(domainId, { file: logo });
await bs.domains.update(domainId, {
  unsubscribe_page: { support_url: "https://acme.dev/help", powered_by: null }, // null follows the team's brand
});
```

## Agent sign-up

An agent can create its own account with no API key; the answer carries the new key and inbox.

```ts
const signup = await new BillionSend().agent.signup({
  human_email: "owner@acme.dev",
  name: "Support agent",
});

if (signup.data) {
  const agent = new BillionSend(signup.data.api_key);
  console.log(signup.data.inbox.email_address);
}
```

## Agent wallet

An agent pays for what it uses from its own crypto wallet, with no sign-up form: `agent.wallet.topup` needs no API key. The first answer is `402` with an [x402](https://x402.org) challenge in the `PAYMENT-REQUIRED` response header; sign it with your x402 client and repeat the request with the signed payment in the `PAYMENT-SIGNATURE` header. The first top-up of a wallet opens its account and returns its key once.

```ts
const bs = new BillionSend();

const first = await bs.agent.wallet.topup({ amount: 5 }); // whole US dollars: 5, 10, 20 or 50
// first.error is the 402; the challenge is in first.headers?.["payment-required"]
const paid = await bs.agent.wallet.topup(
  { amount: 5 },
  { headers: { "PAYMENT-SIGNATURE": signed } }, // what your x402 client made of the challenge
);

if (paid.data?.api_key) {
  const agent = new BillionSend(paid.data.api_key); // returned once, by the wallet's first top-up
  const wallet = await agent.agent.wallet.get(); // the balance, what it pays for, the Free allowance used first
}
```

## Pods

A platform that gives its own customers email creates one pod per customer: its inboxes, domains, webhooks and keys are isolated from every other pod's. `client_id` is your id for the tenant, and a repeat create with it answers the live pod.

```ts
const pod = await bs.pods.create({ name: "Acme Inc.", client_id: "customer_12345" });
if (pod.error) throw pod.error;

const key = await bs.apiKeys.create({ name: "acme", pod_id: pod.data.id }); // a key that reaches only this pod
const inbox = await bs.inboxes.create({ username: "support", pod_id: pod.data.id });
const usage = await bs.pods.usage.get("customer_12345"); // a pod is read by its id or its client_id
```

## Calendar

Every inbox has a calendar. Invitations that arrive by mail land in it, and events you create can invite attendees. Writes take `ifMatch`, the etag you read, and answer `412` when the resource changed since.

```ts
const event = await bs.inboxes.calendar.createEvent("support@acme.dev", {
  title: "Onboarding call",
  start: "2026-12-10T15:00:00",
  end: "2026-12-10T15:30:00",
  timezone: "Europe/Paris",
  attendees: [{ email: "ana@example.com" }],
});

const agenda = await bs.inboxes.calendar.getAgenda("support@acme.dev", {
  after: "2026-12-10T00:00:00Z",
  before: "2026-12-17T00:00:00Z",
});
await bs.inboxes.calendar.respondToEvent("support@acme.dev", eventId, { status: "accepted" });
```

## AI editor and semantic search

`templates.ai.draft` drafts a template from a prompt or a page (or rewrites the selected blocks) and `templates.ai.review` checks one before it is sent. Thread search takes `mode`: `text` (the default), `semantic` or `hybrid`, the last two on an inbox with `semantic_search` switched on.

```ts
const draft = await bs.templates.ai.draft({ prompt: "A welcome email for new customers of a bike shop" });
const review = await bs.templates.ai.review({ subject: "Welcome", html: "<p>Hi {{{FIRST_NAME}}}</p>" });

const found = await bs.inboxes.threads.search("support@acme.dev", { query: "refund for a late parcel", mode: "hybrid" });
```

## Testing

`delivered@test.billionsend.com`, `bounced@test.billionsend.com`, `complained@test.billionsend.com` and `delayed@test.billionsend.com` answer the way a real mailbox would without sending anything, so your code and webhooks can be tested with no risk to your reputation (add `+label` to tell tests apart).

## Configuration

```ts
const bs = new BillionSend({
  apiKey: "bs_...",                       // default: BILLIONSEND_API_KEY
  baseUrl: "https://api.billionsend.com", // default: BILLIONSEND_BASE_URL, then this
  timeoutMs: 60_000,                      // per attempt; event streams are timed only until they open
  maxRetries: 2,                          // see Retries
  fetch: customFetch,                     // default: the global fetch
  headers: { "x-my-header": "value" },    // sent with every request
});
```

Every method takes a last `options` argument with `signal`, `headers`, `timeoutMs` and `maxRetries` for that call (and `idempotencyKey` on the sending operations).

**Conditional writes.** The calendar's writes (`inboxes.calendar.update`, `updateEvent`, `deleteEvent`, `respondToEvent`) take `ifMatch` (the `If-Match` header).

**Batches.** `emails.batch` and `contacts.batch.create` take `batchValidation: "strict" | "permissive"` (the `x-batch-validation` header).

## Resources

| Property | Covers |
| --- | --- |
| `emails` | send, batch, list, get, update, cancel, delete, insights, share, unshare, `metrics` (the time series; `metrics.links`, `metrics.countries`, `metrics.clients`), `attachments` (list, get) |
| `emails.receiving` | received mail: list, get, delete, reply, forward, `attachments` (list, get, text) |
| `domains` | create, list, get, update, delete, verify, connect, `forge` (enable), `claims` (create, get, verify), `unsubscribePage.logo` (upload, delete) |
| `brand` | get, update, `logo` (upload, delete) |
| `apiKeys` | create, list, update, delete |
| `contacts` | create, list, get, update, delete, preferences link, `unreachable` (remove), `batch` (create, get, remove), `imports` (create, list, get), `topics` (list, update), `segments` (list, add, remove) |
| `audiences.contacts` | contacts addressed through an audience: create, get, update, delete |
| `contactProperties`, `segments`, `topics` | create, list, get, update, delete (segment contacts under `segments.contacts`) |
| `broadcasts` | create, list, get, update, delete, send, duplicate, cancel, pause, resume, unschedule, test, recipients, clickedLinks |
| `broadcastGroups` | create, list, get, update, remove, send, cancel (one message from several sending domains) |
| `templates` | create, list, get, update, delete, publish, duplicate, `versions` (restore), `ai` (draft, review) |
| `webhooks` | create, list, get, update, delete, rotateSigningSecret, test, `events` (list, get, replay, `attempts.list`) |
| `suppressions` | create, list, get, delete, `batch` add / remove; an entry is one address or a whole domain (`kind`, `domain`, `removable`; `email` is `null` on a domain entry) |
| `unsubscribes` | create, list |
| `verifications` | availability, estimate, create, list, get |
| `usage`, `deliverability` | get |
| `events` | custom events: create, list, get, update, remove, send; `inbox` (replay, replayDead) for the inbox event log |
| `automations` | create, list, get, update, remove, validate, duplicate, simulate, stop, metrics, `runs` (list, get, cancel, retry, retryFailed) |
| `logs` | list, get |
| `oauthGrants` | list, revoke |
| `inboxes` | create, list, get, update, delete, send, `agent` (get, update), `safety`, `labels`, `threads` (list, get, update, delete, search, assign, `labels`, `emails`: list, get, reply, forward), `quarantine` (list, release), `codes` (latest), `drafts` (create, list, get, update, delete, send, reject), `forwardAddresses` (list, create, sendConfirmation, delete), `filters` (set), `webhook` (set), `messages` (import), `events` (stream, streamInbox), `identity` (get, update, authorize), `calendar` (get, update, listEvents, createEvent, getAgenda, getEvent, updateEvent, deleteEvent, listEventInstances, respondToEvent) |
| `agent` | signup, status, claimEmail, `billing` (get, subscribe, payInvoice, cancel), `wallet` (get, topup) |
| `billing` | get, `plans` (list), `plan` (change), `overage` (set), `addons` (set), `subscription` (cancel, resume), `portal` (create), `invoices` (list, listAll) |
| `team` | get, update, `members` (list, update, remove), `invitations` (list, create, revoke, sendAgain) |
| `notifications` | get, `preferences` (set), `addresses` (add, sendAgain, remove) |
| `exports` | create, get |
| `pods` | create, list (and `listAll`), get, update, delete, `usage` (get) |

Method names are camelCase; request and response fields keep the API's snake_case names. All request and response types are exported, named after the API's schemas (`SendEmailRequest`, `Inbox`, …).

## API coverage

Every operation of the API's OpenAPI document has its method: the 266 `operationId`s are the methods' dotted paths (`emails.send`, `inboxes.threads.emails.reply`). The types are generated from `openapi/api.openapi.json`, the snapshot of the published document kept in the repository, so they follow that snapshot and not the API's later schema changes.

## Development

```bash
pnpm install
pnpm typecheck && pnpm lint && pnpm test:coverage   # fails below 95% lines, branches, functions and statements of the hand-written code
pnpm build && pnpm test:smoke
```

`pnpm test:e2e` runs the SDK against the live API, as a developer would (it needs `BILLIONSEND_E2E_API_KEY`, never runs in CI, and checks every real answer against the published OpenAPI document). It creates only objects named `sdk-e2e-node-…`, sends only to the simulator's success address and deletes what it made.

The contract is `openapi/api.openapi.json`, a snapshot of the published OpenAPI document; its descriptions become the doc comments of the generated types. The tests run every SDK method against a local mock that validates each request and answers from that snapshot, and fail when an operation has no SDK method. When the API changes:

```bash
pnpm openapi:sync               # or: pnpm openapi:sync --from path/to/api.openapi.json
pnpm generate                   # regenerates src/generated/openapi.ts
pnpm test                       # what fails is what the SDK has to follow
pnpm openapi:check              # fails when the snapshot differs from the published document (CI runs it on every push and daily)
```

## Releasing

Publishing is manual; nothing is published on push.

1. Set `version` in `package.json` and `src/version.ts`, add the version's section to the changelog, commit, then tag and push: `git tag v<version> && git push origin main v<version>`.
2. Actions → `release` → Run workflow, on the version tag. The workflow refuses a branch or a tag that differs from `package.json`, runs every check, and publishes with npm Trusted Publishing (no token stored). That needs `@billionsend/node` on npmjs.com → Settings → Trusted Publisher → GitHub Actions to name repository `billionsend/billionsend-node` and workflow `release.yml`.

## License

[MIT](LICENSE)
