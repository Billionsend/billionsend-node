// Every operation in the OpenAPI snapshot must be reachable through exactly one
// SDK call in this table, and every call must hit the operation it claims.
// A new operation in the snapshot without an entry here fails the build; so
// does an SDK call that reaches an endpoint the snapshot does not have.
import { describe, expect, it } from "vitest";
import {
  AuthenticationError,
  type BillionSend,
  type BillionSendError,
  ConflictError,
  EventStream,
  NotFoundError,
  PermissionDeniedError,
  type Result,
  ValidationError,
} from "../src/index.js";
import { OPERATION_KEYS, operation, pointerOf, schemaErrors, successStatus } from "./contract/spec.js";
import { API_KEY, ID, ID2, ID3, LOGO_PNG, sampleBody, useContractMock } from "./helpers.js";

type Call = (bs: BillionSend) => Promise<Result<unknown>>;

const INBOX = "support@example.com";
const send = {
  from: "Acme <hello@example.com>",
  to: ["person@example.com"],
  subject: "Hi",
  html: "<p>Hi</p>",
};

const RFC822 = "From: ana@example.com\r\nTo: support@example.com\r\nSubject: Old\r\n\r\nHello\r\n";
const ETAG = '"v3"';
const IMPORT_PARAMS = { received_at: "2024-05-01T10:00:00Z", thread_key: "thread-9", read: "true" } as const;

const CALLS: Record<string, Call> = {
  // Emails
  "POST /emails": (bs) => bs.emails.send(send, { idempotencyKey: "welcome-1" }),
  "POST /emails/batch": (bs) => bs.emails.batch([send, { ...send, subject: "Second" }]),
  "GET /emails": (bs) => bs.emails.list({ limit: 10 }),
  "GET /emails/{id}": (bs) => bs.emails.get(ID),
  "PATCH /emails/{id}": (bs) => bs.emails.update(ID, sampleBody("PATCH /emails/{id}")),
  "POST /emails/{id}/cancel": (bs) => bs.emails.cancel(ID),
  "DELETE /emails/{id}": (bs) => bs.emails.delete(ID),
  "GET /emails/{id}/insights": (bs) => bs.emails.insights(ID),
  "GET /emails/metrics": (bs) =>
    bs.emails.metrics({ metrics: ["delivered", "opened"], dimensions: ["period"], granularity: "daily" }),
  "GET /emails/metrics/links": (bs) => bs.emails.metrics.links({ limit: 10 }),
  "GET /emails/metrics/countries": (bs) => bs.emails.metrics.countries({ domain_id: [ID] }),
  "GET /emails/metrics/clients": (bs) => bs.emails.metrics.clients({ broadcast_id: [ID] }),
  "POST /emails/{id}/share": (bs) => bs.emails.share(ID, sampleBody("POST /emails/{id}/share")),
  "DELETE /emails/{id}/share": (bs) => bs.emails.unshare(ID),
  "GET /emails/{email_id}/attachments": (bs) => bs.emails.attachments.list(ID, { limit: 5 }),
  "GET /emails/{email_id}/attachments/{id}": (bs) => bs.emails.attachments.get(ID, ID2),
  "GET /emails/receiving": (bs) =>
    bs.emails.receiving.list({
      limit: 5,
      unread: "true",
      start_date: "2026-11-01",
      end_date: "2026-11-30T23:59:59Z",
    }),
  "GET /emails/receiving/{id}": (bs) => bs.emails.receiving.get(ID, { html_format: "cid" }),
  "DELETE /emails/receiving/{id}": (bs) => bs.emails.receiving.delete(ID),
  "POST /emails/receiving/{id}/reply": (bs) =>
    bs.emails.receiving.reply(ID, sampleBody("POST /emails/receiving/{id}/reply"), { idempotencyKey: "r-1" }),
  "POST /emails/receiving/{id}/forward": (bs) =>
    bs.emails.receiving.forward(ID, sampleBody("POST /emails/receiving/{id}/forward")),
  "GET /emails/receiving/{email_id}/attachments": (bs) => bs.emails.receiving.attachments.list(ID),
  "GET /emails/receiving/{email_id}/attachments/{id}": (bs) => bs.emails.receiving.attachments.get(ID, ID2),
  "GET /emails/receiving/{email_id}/attachments/{id}/text": (bs) =>
    bs.emails.receiving.attachments.text(ID, ID2),

  // Domains, API keys, webhooks, account
  "POST /domains": (bs) => bs.domains.create(sampleBody("POST /domains")),
  "GET /domains": (bs) => bs.domains.list(),
  "GET /domains/{id}": (bs) => bs.domains.get(ID),
  "PATCH /domains/{id}": (bs) => bs.domains.update(ID, sampleBody("PATCH /domains/{id}")),
  "DELETE /domains/{id}": (bs) => bs.domains.delete(ID),
  "POST /domains/{id}/verify": (bs) => bs.domains.verify(ID, sampleBody("POST /domains/{id}/verify")),
  "PUT /domains/{id}/unsubscribe-page/logo": (bs) =>
    bs.domains.unsubscribePage.logo.upload(ID, { file: LOGO_PNG }),
  "DELETE /domains/{id}/unsubscribe-page/logo": (bs) => bs.domains.unsubscribePage.logo.delete(ID),
  "GET /brand": (bs) => bs.brand.get(),
  "PATCH /brand": (bs) => bs.brand.update(sampleBody("PATCH /brand")),
  "PUT /brand/logo": (bs) => bs.brand.logo.upload({ file: LOGO_PNG }),
  "DELETE /brand/logo": (bs) => bs.brand.logo.delete(),
  "POST /domains/claim": (bs) => bs.domains.claims.create(sampleBody("POST /domains/claim")),
  "GET /domains/{id}/claim": (bs) => bs.domains.claims.get(ID),
  "POST /domains/{id}/claim/verify": (bs) => bs.domains.claims.verify(ID),
  "POST /api-keys": (bs) => bs.apiKeys.create(sampleBody("POST /api-keys")),
  "PATCH /api-keys/{id}": (bs) => bs.apiKeys.update(ID, sampleBody("PATCH /api-keys/{id}")),
  "GET /api-keys": (bs) => bs.apiKeys.list(),
  "DELETE /api-keys/{id}": (bs) => bs.apiKeys.delete(ID),
  "POST /webhooks": (bs) => bs.webhooks.create(sampleBody("POST /webhooks")),
  "GET /webhooks": (bs) => bs.webhooks.list(),
  "GET /webhooks/{id}": (bs) => bs.webhooks.get(ID),
  "PATCH /webhooks/{id}": (bs) => bs.webhooks.update(ID, sampleBody("PATCH /webhooks/{id}")),
  "DELETE /webhooks/{id}": (bs) => bs.webhooks.delete(ID),
  "POST /webhooks/{id}/signing-secret/rotate": (bs) =>
    bs.webhooks.rotateSigningSecret(ID, sampleBody("POST /webhooks/{id}/signing-secret/rotate")),
  "GET /webhooks/{id}/events": (bs) => bs.webhooks.events.list(ID, { limit: 5 }),
  "GET /webhooks/{id}/events/{event_id}": (bs) => bs.webhooks.events.get(ID, ID2),
  "POST /webhooks/{id}/events/{event_id}/replay": (bs) => bs.webhooks.events.replay(ID, ID2),
  "GET /webhooks/{id}/events/{event_id}/attempts": (bs) => bs.webhooks.events.attempts.list(ID, ID2),
  "GET /logs": (bs) => bs.logs.list({ limit: 10 }),
  "GET /logs/{id}": (bs) => bs.logs.get(ID),
  "GET /oauth/grants": (bs) => bs.oauthGrants.list(),
  "DELETE /oauth/grants/{id}": (bs) => bs.oauthGrants.revoke(ID),
  "GET /usage": (bs) => bs.usage.get(),
  "GET /deliverability": (bs) => bs.deliverability.get(),
  "POST /agent/signup": (bs) => bs.agent.signup(sampleBody("POST /agent/signup")),
  "GET /agent/status": (bs) => bs.agent.status(),
  "POST /agent/claim-email": (bs) => bs.agent.claimEmail(),

  // Contacts and lists
  "POST /contacts": (bs) => bs.contacts.create(sampleBody("POST /contacts")),
  "GET /contacts": (bs) => bs.contacts.list({ limit: 2 }),
  "POST /contacts/batch": (bs) =>
    bs.contacts.batch.create(
      sampleBody("POST /contacts/batch"),
      { on_conflict: "skip" },
      { batchValidation: "permissive" },
    ),
  "POST /contacts/batch/get": (bs) => bs.contacts.batch.get(sampleBody("POST /contacts/batch/get")),
  "POST /contacts/batch/remove": (bs) => bs.contacts.batch.remove(sampleBody("POST /contacts/batch/remove")),
  "GET /contacts/imports": (bs) => bs.contacts.imports.list({ status: "completed" }),
  "POST /contacts/imports": (bs) =>
    bs.contacts.imports.create({ file: "email\nana@example.com\n", on_conflict: "skip" }),
  "GET /contacts/imports/{id}": (bs) => bs.contacts.imports.get(ID),
  "GET /contacts/{id}/segments": (bs) => bs.contacts.segments.list(ID, { limit: 5 }),
  "GET /contacts/{id}": (bs) => bs.contacts.get("person@example.com"),
  "PATCH /contacts/{id}": (bs) => bs.contacts.update(ID, sampleBody("PATCH /contacts/{id}")),
  "DELETE /contacts/{id}": (bs) => bs.contacts.delete(ID, { erase: "true" }),
  "POST /contacts/{id}/preferences-link": (bs) => bs.contacts.preferencesLink(ID),
  "GET /contacts/{id}/topics": (bs) => bs.contacts.topics.list(ID),
  "PATCH /contacts/{id}/topics": (bs) =>
    bs.contacts.topics.update(ID, sampleBody("PATCH /contacts/{id}/topics")),
  "POST /contacts/{id}/segments/{segmentId}": (bs) => bs.contacts.segments.add(ID, ID2),
  "DELETE /contacts/{id}/segments/{segmentId}": (bs) => bs.contacts.segments.remove(ID, ID2),
  "POST /audiences/{audienceId}/contacts": (bs) =>
    bs.audiences.contacts.create(ID, sampleBody("POST /audiences/{audienceId}/contacts")),
  "GET /audiences/{audienceId}/contacts/{id}": (bs) => bs.audiences.contacts.get(ID, ID2),
  "PATCH /audiences/{audienceId}/contacts/{id}": (bs) =>
    bs.audiences.contacts.update(ID, ID2, sampleBody("PATCH /audiences/{audienceId}/contacts/{id}")),
  "DELETE /audiences/{audienceId}/contacts/{id}": (bs) => bs.audiences.contacts.delete(ID, ID2),
  "POST /contact-properties": (bs) => bs.contactProperties.create(sampleBody("POST /contact-properties")),
  "GET /contact-properties": (bs) => bs.contactProperties.list(),
  "GET /contact-properties/{id}": (bs) => bs.contactProperties.get(ID),
  "PATCH /contact-properties/{id}": (bs) =>
    bs.contactProperties.update(ID, sampleBody("PATCH /contact-properties/{id}")),
  "DELETE /contact-properties/{id}": (bs) => bs.contactProperties.delete(ID),
  "POST /segments": (bs) => bs.segments.create(sampleBody("POST /segments")),
  "GET /segments": (bs) => bs.segments.list(),
  "GET /segments/{id}": (bs) => bs.segments.get(ID),
  "PATCH /segments/{id}": (bs) => bs.segments.update(ID, sampleBody("PATCH /segments/{id}")),
  "DELETE /segments/{id}": (bs) => bs.segments.delete(ID),
  "GET /segments/{id}/contacts": (bs) => bs.segments.contacts.list(ID, { limit: 50 }),
  "POST /topics": (bs) => bs.topics.create(sampleBody("POST /topics")),
  "GET /topics": (bs) => bs.topics.list(),
  "GET /topics/{id}": (bs) => bs.topics.get(ID),
  "PATCH /topics/{id}": (bs) => bs.topics.update(ID, sampleBody("PATCH /topics/{id}")),
  "DELETE /topics/{id}": (bs) => bs.topics.delete(ID),

  // Broadcasts and templates
  "POST /broadcasts": (bs) => bs.broadcasts.create(sampleBody("POST /broadcasts")),
  "GET /broadcasts": (bs) => bs.broadcasts.list(),
  "GET /broadcasts/{id}": (bs) => bs.broadcasts.get(ID),
  "PATCH /broadcasts/{id}": (bs) => bs.broadcasts.update(ID, sampleBody("PATCH /broadcasts/{id}")),
  "DELETE /broadcasts/{id}": (bs) => bs.broadcasts.delete(ID),
  "GET /broadcasts/{id}/recipients": (bs) => bs.broadcasts.recipients(ID, { type: "bounced" }),
  "GET /broadcasts/{id}/clicked-links": (bs) => bs.broadcasts.clickedLinks(ID, { limit: 5 }),
  "POST /broadcasts/{id}/send": (bs) => bs.broadcasts.send(ID, sampleBody("POST /broadcasts/{id}/send")),
  "POST /broadcasts/{id}/estimate": (bs) =>
    bs.broadcasts.estimate(ID, sampleBody("POST /broadcasts/{id}/estimate")),
  "POST /broadcasts/{id}/duplicate": (bs) => bs.broadcasts.duplicate(ID),
  "POST /broadcasts/{id}/cancel": (bs) => bs.broadcasts.cancel(ID),
  "POST /broadcast-groups": (bs) => bs.broadcastGroups.create(sampleBody("POST /broadcast-groups")),
  "GET /broadcast-groups": (bs) => bs.broadcastGroups.list({ limit: 5 }),
  "GET /broadcast-groups/{id}": (bs) => bs.broadcastGroups.get(ID),
  "PATCH /broadcast-groups/{id}": (bs) =>
    bs.broadcastGroups.update(ID, sampleBody("PATCH /broadcast-groups/{id}")),
  "DELETE /broadcast-groups/{id}": (bs) => bs.broadcastGroups.remove(ID),
  "POST /broadcast-groups/{id}/send": (bs) =>
    bs.broadcastGroups.send(ID, sampleBody("POST /broadcast-groups/{id}/send")),
  "POST /broadcast-groups/{id}/cancel": (bs) => bs.broadcastGroups.cancel(ID),
  "POST /templates": (bs) => bs.templates.create(sampleBody("POST /templates")),
  "GET /templates": (bs) => bs.templates.list(),
  "GET /templates/{id}": (bs) => bs.templates.get("welcome-email"),
  "PATCH /templates/{id}": (bs) => bs.templates.update(ID, sampleBody("PATCH /templates/{id}")),
  "DELETE /templates/{id}": (bs) => bs.templates.delete(ID),
  "POST /templates/{id}/publish": (bs) => bs.templates.publish(ID),
  "POST /templates/{id}/duplicate": (bs) => bs.templates.duplicate(ID),

  // Automations and custom events
  "POST /events": (bs) => bs.events.create(sampleBody("POST /events")),
  "GET /events": (bs) => bs.events.list({ limit: 10 }),
  "POST /events/send": (bs) => bs.events.send(sampleBody("POST /events/send"), { idempotencyKey: "ev-1" }),
  "GET /events/{id_or_name}": (bs) => bs.events.get("order.paid"),
  "PATCH /events/{id_or_name}": (bs) => bs.events.update(ID, sampleBody("PATCH /events/{id_or_name}")),
  "DELETE /events/{id_or_name}": (bs) => bs.events.remove(ID),
  "POST /automations": (bs) => bs.automations.create(sampleBody("POST /automations")),
  "GET /automations": (bs) => bs.automations.list({ status: "enabled" }),
  "POST /automations/validate": (bs) => bs.automations.validate(sampleBody("POST /automations/validate")),
  "GET /automations/{id}": (bs) => bs.automations.get(ID),
  "PATCH /automations/{id}": (bs) => bs.automations.update(ID, sampleBody("PATCH /automations/{id}")),
  "DELETE /automations/{id}": (bs) => bs.automations.remove(ID),
  "POST /automations/{id}/duplicate": (bs) => bs.automations.duplicate(ID),
  "POST /automations/{id}/simulate": (bs) =>
    bs.automations.simulate(ID, sampleBody("POST /automations/{id}/simulate")),
  "POST /automations/{id}/stop": (bs) => bs.automations.stop(ID),
  "GET /automations/{id}/metrics": (bs) => bs.automations.metrics(ID, { start_date: "2026-11-01" }),
  "GET /automations/{id}/runs": (bs) => bs.automations.runs.list(ID, { status: "running" }),
  "GET /automations/{id}/runs/{run_id}": (bs) => bs.automations.runs.get(ID, ID2),
  "POST /automations/{id}/runs/{run_id}/cancel": (bs) => bs.automations.runs.cancel(ID, ID2),

  // Suppressions, unsubscribes, verifications
  "POST /suppressions/batch/add": (bs) =>
    bs.suppressions.batch.add(sampleBody("POST /suppressions/batch/add")),
  "POST /suppressions/batch/remove": (bs) =>
    bs.suppressions.batch.remove(sampleBody("POST /suppressions/batch/remove")),
  "POST /suppressions": (bs) => bs.suppressions.create(sampleBody("POST /suppressions")),
  "GET /suppressions": (bs) => bs.suppressions.list({ origin: "bounce" }),
  "GET /suppressions/{id}": (bs) => bs.suppressions.get(ID),
  "DELETE /suppressions/{id}": (bs) => bs.suppressions.delete(ID),
  "GET /unsubscribes": (bs) => bs.unsubscribes.list({ domain_id: ID }),
  "POST /unsubscribes": (bs) => bs.unsubscribes.create(sampleBody("POST /unsubscribes")),
  "POST /unsubscribes/resubscribe": (bs) =>
    bs.unsubscribes.resubscribe(sampleBody("POST /unsubscribes/resubscribe")),
  "GET /verifications/availability": (bs) => bs.verifications.availability(),
  "POST /verifications/estimate": (bs) =>
    bs.verifications.estimate(sampleBody("POST /verifications/estimate")),
  "POST /verifications": (bs) => bs.verifications.create(sampleBody("POST /verifications")),
  "GET /verifications": (bs) => bs.verifications.list(),
  "GET /verifications/{id}": (bs) => bs.verifications.get(ID),

  // Inboxes
  "POST /inboxes": (bs) => bs.inboxes.create(sampleBody("POST /inboxes")),
  "GET /inboxes": (bs) => bs.inboxes.list({ kind: "agent", limit: 10 }),
  "GET /inboxes/{inbox_id}": (bs) => bs.inboxes.get(INBOX),
  "PATCH /inboxes/{inbox_id}": (bs) => bs.inboxes.update(ID, sampleBody("PATCH /inboxes/{inbox_id}")),
  "DELETE /inboxes/{inbox_id}": (bs) => bs.inboxes.delete(ID),
  "POST /inboxes/{inbox_id}/emails": (bs) =>
    bs.inboxes.send(ID, sampleBody("POST /inboxes/{inbox_id}/emails"), { idempotencyKey: "s-1" }),
  "GET /inboxes/{inbox_id}/agent": (bs) => bs.inboxes.agent.get(ID),
  "PATCH /inboxes/{inbox_id}/agent": (bs) =>
    bs.inboxes.agent.update(ID, sampleBody("PATCH /inboxes/{inbox_id}/agent")),
  "GET /inboxes/{inbox_id}/safety": (bs) => bs.inboxes.safety.get(ID),
  "PATCH /inboxes/{inbox_id}/safety": (bs) =>
    bs.inboxes.safety.update(ID, sampleBody("PATCH /inboxes/{inbox_id}/safety")),
  "GET /inboxes/{inbox_id}/labels": (bs) => bs.inboxes.labels.list(ID),
  "POST /inboxes/{inbox_id}/labels": (bs) =>
    bs.inboxes.labels.create(ID, sampleBody("POST /inboxes/{inbox_id}/labels")),
  "PATCH /inboxes/{inbox_id}/labels/{label_id}": (bs) =>
    bs.inboxes.labels.update(ID, ID2, sampleBody("PATCH /inboxes/{inbox_id}/labels/{label_id}")),
  "DELETE /inboxes/{inbox_id}/labels/{label_id}": (bs) => bs.inboxes.labels.delete(ID, ID2),
  "GET /inboxes/{inbox_id}/threads": (bs) => bs.inboxes.threads.list(ID, { folders: "inbox", read: false }),
  "GET /inboxes/{inbox_id}/threads/search": (bs) =>
    bs.inboxes.threads.search(ID, { query: "invoice", has_attachment: true }),
  "GET /inboxes/{inbox_id}/threads/{thread_id}": (bs) => bs.inboxes.threads.get(ID, ID2),
  "PATCH /inboxes/{inbox_id}/threads/{thread_id}": (bs) =>
    bs.inboxes.threads.update(ID, ID2, sampleBody("PATCH /inboxes/{inbox_id}/threads/{thread_id}")),
  "DELETE /inboxes/{inbox_id}/threads/{thread_id}": (bs) => bs.inboxes.threads.delete(ID, ID2),
  "POST /inboxes/{inbox_id}/threads/{thread_id}/labels": (bs) =>
    bs.inboxes.threads.labels.add(ID, ID2, sampleBody("POST /inboxes/{inbox_id}/threads/{thread_id}/labels")),
  "PUT /inboxes/{inbox_id}/threads/{thread_id}/labels": (bs) =>
    bs.inboxes.threads.labels.set(ID, ID2, sampleBody("PUT /inboxes/{inbox_id}/threads/{thread_id}/labels")),
  "DELETE /inboxes/{inbox_id}/threads/{thread_id}/labels/{label_id}": (bs) =>
    bs.inboxes.threads.labels.remove(ID, ID2, ID3),
  "GET /inboxes/{inbox_id}/threads/{thread_id}/emails": (bs) => bs.inboxes.threads.emails.list(ID, ID2),
  "GET /inboxes/{inbox_id}/threads/{thread_id}/emails/{email_id}": (bs) =>
    bs.inboxes.threads.emails.get(ID, ID2, ID3, { include_quarantined: true }),
  "POST /inboxes/{inbox_id}/threads/{thread_id}/emails/{email_id}/reply": (bs) =>
    bs.inboxes.threads.emails.reply(
      ID,
      ID2,
      ID3,
      sampleBody("POST /inboxes/{inbox_id}/threads/{thread_id}/emails/{email_id}/reply"),
    ),
  "POST /inboxes/{inbox_id}/threads/{thread_id}/emails/{email_id}/forward": (bs) =>
    bs.inboxes.threads.emails.forward(
      ID,
      ID2,
      ID3,
      sampleBody("POST /inboxes/{inbox_id}/threads/{thread_id}/emails/{email_id}/forward"),
    ),
  "GET /inboxes/{inbox_id}/quarantine": (bs) => bs.inboxes.quarantine.list(ID),
  "POST /inboxes/{inbox_id}/quarantine/{email_id}/release": (bs) =>
    bs.inboxes.quarantine.release(ID, ID2, { trust_sender: true }),
  "GET /inboxes/{inbox_id}/codes/latest": (bs) =>
    bs.inboxes.codes.latest(ID, { wait: 10, from: "example.com" }),
  "POST /inboxes/{inbox_id}/drafts": (bs) =>
    bs.inboxes.drafts.create(ID, sampleBody("POST /inboxes/{inbox_id}/drafts")),
  "GET /inboxes/{inbox_id}/drafts": (bs) => bs.inboxes.drafts.list(ID, { limit: 20 }),
  "GET /inboxes/{inbox_id}/drafts/{draft_id}": (bs) => bs.inboxes.drafts.get(ID, ID2),
  "PATCH /inboxes/{inbox_id}/drafts/{draft_id}": (bs) =>
    bs.inboxes.drafts.update(ID, ID2, sampleBody("PATCH /inboxes/{inbox_id}/drafts/{draft_id}")),
  "DELETE /inboxes/{inbox_id}/drafts/{draft_id}": (bs) => bs.inboxes.drafts.delete(ID, ID2),
  "POST /inboxes/{inbox_id}/drafts/{draft_id}/send": (bs) =>
    bs.inboxes.drafts.send(ID, ID2, { idempotencyKey: "d-1" }),
  "POST /inboxes/{inbox_id}/drafts/{draft_id}/reject": (bs) => bs.inboxes.drafts.reject(ID, ID2),
  "GET /inboxes/events": (bs) =>
    bs.inboxes.events.stream({ types: "inbox.email.received" }, { reconnect: false }),
  "GET /inboxes/{inbox_id}/events": (bs) =>
    bs.inboxes.events.streamInbox(INBOX, undefined, { reconnect: false }),

  // Broadcast controls, template versions, domain connect, webhook test
  "POST /broadcasts/{id}/pause": (bs) => bs.broadcasts.pause(ID),
  "POST /broadcasts/{id}/resume": (bs) => bs.broadcasts.resume(ID),
  "POST /broadcasts/{id}/unschedule": (bs) => bs.broadcasts.unschedule(ID),
  "POST /broadcasts/{id}/test": (bs) => bs.broadcasts.test(ID),
  "POST /templates/{id}/versions/{version}/restore": (bs) => bs.templates.versions.restore(ID, 3),
  "GET /domains/{id}/connect": (bs) => bs.domains.connect(ID),
  "POST /domains/{id}/forge": (bs) => bs.domains.forge.enable(ID, sampleBody("POST /domains/{id}/forge")),
  "POST /webhooks/{id}/test": (bs) => bs.webhooks.test(ID),
  "POST /contacts/unreachable/delete": (bs) => bs.contacts.unreachable.remove(),
  "POST /events/inbox/{id}/replay": (bs) => bs.events.inbox.replay(ID),
  "POST /events/inbox/replay-dead": (bs) => bs.events.inbox.replayDead(),
  "POST /automations/{id}/runs/{run_id}/retry": (bs) => bs.automations.runs.retry(ID, ID2),
  "POST /automations/{id}/runs/retry-failed": (bs) =>
    bs.automations.runs.retryFailed(ID, sampleBody("POST /automations/{id}/runs/retry-failed")),

  // Billing, team, notifications, exports
  "GET /billing": (bs) => bs.billing.get(),
  "GET /billing/plans": (bs) => bs.billing.plans.list(),
  "POST /billing/plan": (bs) => bs.billing.plan.change(sampleBody("POST /billing/plan")),
  "PUT /billing/overage": (bs) => bs.billing.overage.set(sampleBody("PUT /billing/overage")),
  "PUT /billing/addons": (bs) => bs.billing.addons.set(sampleBody("PUT /billing/addons")),
  "POST /billing/cancel": (bs) => bs.billing.subscription.cancel(),
  "POST /billing/resume": (bs) => bs.billing.subscription.resume(),
  "POST /billing/portal": (bs) => bs.billing.portal.create(),
  "GET /billing/invoices": (bs) => bs.billing.invoices.list({ limit: 5 }),
  "GET /team": (bs) => bs.team.get(),
  "PATCH /team": (bs) => bs.team.update(sampleBody("PATCH /team")),
  "GET /team/members": (bs) => bs.team.members.list(),
  "PATCH /team/members/{user_id}": (bs) =>
    bs.team.members.update(ID, sampleBody("PATCH /team/members/{user_id}")),
  "DELETE /team/members/{user_id}": (bs) => bs.team.members.remove(ID),
  "GET /team/invitations": (bs) => bs.team.invitations.list(),
  "POST /team/invitations": (bs) => bs.team.invitations.create(sampleBody("POST /team/invitations")),
  "DELETE /team/invitations/{id}": (bs) => bs.team.invitations.revoke(ID),
  "POST /team/invitations/{id}/send-again": (bs) => bs.team.invitations.sendAgain(ID),
  "GET /notifications": (bs) => bs.notifications.get(),
  "PUT /notifications/preferences": (bs) =>
    bs.notifications.preferences.set(sampleBody("PUT /notifications/preferences")),
  "POST /notifications/addresses": (bs) =>
    bs.notifications.addresses.add(sampleBody("POST /notifications/addresses")),
  "POST /notifications/addresses/{id}/send-again": (bs) => bs.notifications.addresses.sendAgain(ID),
  "DELETE /notifications/addresses/{id}": (bs) => bs.notifications.addresses.remove(ID),
  "POST /exports": (bs) => bs.exports.create(sampleBody("POST /exports")),
  "GET /exports/{id}": (bs) => bs.exports.get(ID),
  "GET /agent/billing": (bs) => bs.agent.billing.get(),
  "POST /agent/billing/plan": (bs) => bs.agent.billing.subscribe(sampleBody("POST /agent/billing/plan")),
  "POST /agent/billing/invoice": (bs) => bs.agent.billing.payInvoice(),
  "POST /agent/billing/cancel": (bs) => bs.agent.billing.cancel(sampleBody("POST /agent/billing/cancel")),

  // Inbox forwarding, filters, webhook, assignment, import
  "GET /inboxes/{inbox_id}/forward-addresses": (bs) => bs.inboxes.forwardAddresses.list(ID),
  "POST /inboxes/{inbox_id}/forward-addresses": (bs) =>
    bs.inboxes.forwardAddresses.create(ID, sampleBody("POST /inboxes/{inbox_id}/forward-addresses")),
  "POST /inboxes/{inbox_id}/forward-addresses/{address_id}/confirmation": (bs) =>
    bs.inboxes.forwardAddresses.sendConfirmation(ID, ID2),
  "DELETE /inboxes/{inbox_id}/forward-addresses/{address_id}": (bs) =>
    bs.inboxes.forwardAddresses.delete(ID, ID2),
  "PUT /inboxes/{inbox_id}/filters": (bs) =>
    bs.inboxes.filters.set(ID, sampleBody("PUT /inboxes/{inbox_id}/filters")),
  "PUT /inboxes/{inbox_id}/webhook": (bs) =>
    bs.inboxes.webhook.set(ID, sampleBody("PUT /inboxes/{inbox_id}/webhook")),
  "PUT /inboxes/{inbox_id}/threads/{thread_id}/assignee": (bs) =>
    bs.inboxes.threads.assign(ID, ID2, sampleBody("PUT /inboxes/{inbox_id}/threads/{thread_id}/assignee")),
  "POST /inboxes/{inbox_id}/messages/import": (bs) => bs.inboxes.messages.import(ID, RFC822, IMPORT_PARAMS),

  // Pods, AI editor, identity, calendar
  "POST /pods": (bs) => bs.pods.create(sampleBody("POST /pods")),
  "GET /pods": (bs) => bs.pods.list({ limit: 5, client_id: "customer-7" }),
  "GET /pods/{pod_id}": (bs) => bs.pods.get(ID),
  "PATCH /pods/{pod_id}": (bs) => bs.pods.update(ID, sampleBody("PATCH /pods/{pod_id}")),
  "DELETE /pods/{pod_id}": (bs) => bs.pods.delete(ID),
  "GET /pods/{pod_id}/usage": (bs) => bs.pods.usage.get(ID),
  "POST /templates/ai/draft": (bs) => bs.templates.ai.draft(sampleBody("POST /templates/ai/draft")),
  "POST /templates/ai/review": (bs) => bs.templates.ai.review(sampleBody("POST /templates/ai/review")),
  "GET /inboxes/{inbox_id}/identity": (bs) => bs.inboxes.identity.get(ID),
  "PATCH /inboxes/{inbox_id}/identity": (bs) =>
    bs.inboxes.identity.update(ID, sampleBody("PATCH /inboxes/{inbox_id}/identity")),
  "POST /inboxes/{inbox_id}/identity/authorize": (bs) =>
    bs.inboxes.identity.authorize(ID, sampleBody("POST /inboxes/{inbox_id}/identity/authorize")),
  "GET /inboxes/{inbox_id}/calendar": (bs) => bs.inboxes.calendar.get(ID),
  "PATCH /inboxes/{inbox_id}/calendar": (bs) =>
    bs.inboxes.calendar.update(ID, sampleBody("PATCH /inboxes/{inbox_id}/calendar"), { ifMatch: ETAG }),
  "GET /inboxes/{inbox_id}/calendar/events": (bs) =>
    bs.inboxes.calendar.listEvents(ID, { limit: 5, page_token: "next" }),
  "POST /inboxes/{inbox_id}/calendar/events": (bs) =>
    bs.inboxes.calendar.createEvent(ID, sampleBody("POST /inboxes/{inbox_id}/calendar/events")),
  "GET /inboxes/{inbox_id}/calendar/agenda": (bs) =>
    bs.inboxes.calendar.getAgenda(ID, { after: "2026-12-01T00:00:00Z", before: "2026-12-08T00:00:00Z" }),
  "GET /inboxes/{inbox_id}/calendar/events/{event_id}": (bs) => bs.inboxes.calendar.getEvent(ID, ID2),
  "PATCH /inboxes/{inbox_id}/calendar/events/{event_id}": (bs) =>
    bs.inboxes.calendar.updateEvent(
      ID,
      ID2,
      sampleBody("PATCH /inboxes/{inbox_id}/calendar/events/{event_id}"),
      { ifMatch: ETAG },
    ),
  "DELETE /inboxes/{inbox_id}/calendar/events/{event_id}": (bs) =>
    bs.inboxes.calendar.deleteEvent(ID, ID2, { send_invites: "true" }, { ifMatch: ETAG }),
  "GET /inboxes/{inbox_id}/calendar/events/{event_id}/instances": (bs) =>
    bs.inboxes.calendar.listEventInstances(ID, ID2, { limit: 10 }),
  "POST /inboxes/{inbox_id}/calendar/events/{event_id}/respond": (bs) =>
    bs.inboxes.calendar.respondToEvent(
      ID,
      ID2,
      sampleBody("POST /inboxes/{inbox_id}/calendar/events/{event_id}/respond"),
      { ifMatch: ETAG },
    ),
};

/** What a call must send besides its (schema-built) body: the query, headers and a body that is not the sample. */
interface Expectation {
  query?: Record<string, string>;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  body?: unknown;
}

const batchItems = [send, { ...send, subject: "Second" }];
const EXPECT: Record<string, Expectation> = {
  "POST /emails": { body: send, idempotencyKey: "welcome-1" },
  "POST /emails/batch": { body: batchItems },
  "GET /emails": { query: { limit: "10" } },
  "GET /emails/metrics": {
    query: { metrics: "delivered,opened", dimensions: "period", granularity: "daily" },
  },
  "GET /emails/metrics/links": { query: { limit: "10" } },
  "GET /emails/metrics/countries": { query: { domain_id: ID } },
  "GET /emails/metrics/clients": { query: { broadcast_id: ID } },
  "GET /emails/{email_id}/attachments": { query: { limit: "5" } },
  "GET /emails/receiving": {
    query: { limit: "5", unread: "true", start_date: "2026-11-01", end_date: "2026-11-30T23:59:59Z" },
  },
  "GET /billing/invoices": { query: { limit: "5" } },
  "POST /inboxes/{inbox_id}/messages/import": { query: IMPORT_PARAMS },
  "GET /pods": { query: { limit: "5", client_id: "customer-7" } },
  "PATCH /inboxes/{inbox_id}/calendar": { headers: { "if-match": ETAG } },
  "GET /inboxes/{inbox_id}/calendar/events": { query: { limit: "5", page_token: "next" } },
  "GET /inboxes/{inbox_id}/calendar/agenda": {
    query: { after: "2026-12-01T00:00:00Z", before: "2026-12-08T00:00:00Z" },
  },
  "PATCH /inboxes/{inbox_id}/calendar/events/{event_id}": { headers: { "if-match": ETAG } },
  "DELETE /inboxes/{inbox_id}/calendar/events/{event_id}": {
    query: { send_invites: "true" },
    headers: { "if-match": ETAG },
  },
  "GET /inboxes/{inbox_id}/calendar/events/{event_id}/instances": { query: { limit: "10" } },
  "POST /inboxes/{inbox_id}/calendar/events/{event_id}/respond": { headers: { "if-match": ETAG } },
  "GET /emails/receiving/{id}": { query: { html_format: "cid" } },
  "POST /emails/receiving/{id}/reply": { idempotencyKey: "r-1" },
  "GET /logs": { query: { limit: "10" } },
  "GET /webhooks/{id}/events": { query: { limit: "5" } },
  "POST /contacts/batch": { query: { on_conflict: "skip" }, headers: { "x-batch-validation": "permissive" } },
  "GET /contacts": { query: { limit: "2" } },
  "GET /contacts/imports": { query: { status: "completed" } },
  "GET /contacts/{id}/segments": { query: { limit: "5" } },
  "DELETE /contacts/{id}": { query: { erase: "true" } },
  "GET /segments/{id}/contacts": { query: { limit: "50" } },
  "GET /broadcast-groups": { query: { limit: "5" } },
  "GET /broadcasts/{id}/recipients": { query: { type: "bounced" } },
  "GET /broadcasts/{id}/clicked-links": { query: { limit: "5" } },
  "POST /events/send": { idempotencyKey: "ev-1" },
  "GET /events": { query: { limit: "10" } },
  "GET /automations": { query: { status: "enabled" } },
  "GET /automations/{id}/metrics": { query: { start_date: "2026-11-01" } },
  "GET /automations/{id}/runs": { query: { status: "running" } },
  "GET /suppressions": { query: { origin: "bounce" } },
  "GET /unsubscribes": { query: { domain_id: ID } },
  "GET /inboxes": { query: { kind: "agent", limit: "10" } },
  "POST /inboxes/{inbox_id}/emails": { idempotencyKey: "s-1" },
  "GET /inboxes/{inbox_id}/threads": { query: { folders: "inbox", read: "false" } },
  "GET /inboxes/{inbox_id}/threads/search": { query: { query: "invoice", has_attachment: "true" } },
  "GET /inboxes/{inbox_id}/threads/{thread_id}/emails/{email_id}": { query: { include_quarantined: "true" } },
  "POST /inboxes/{inbox_id}/quarantine/{email_id}/release": { body: { trust_sender: true } },
  "GET /inboxes/{inbox_id}/codes/latest": { query: { wait: "10", from: "example.com" } },
  "GET /inboxes/{inbox_id}/drafts": { query: { limit: "20" } },
  "POST /inboxes/{inbox_id}/drafts/{draft_id}/send": { idempotencyKey: "d-1" },
  "GET /inboxes/events": { query: { types: "inbox.email.received" } },
};

/** The ids a call passes when they are not the three sample ids, in path order. */
const PATH_ARGS: Record<string, string[]> = {
  "POST /templates/{id}/versions/{version}/restore": [ID, "3"],
  "GET /contacts/{id}": ["person@example.com"],
  "GET /templates/{id}": ["welcome-email"],
  "GET /events/{id_or_name}": ["order.paid"],
  "GET /inboxes/{inbox_id}": [INBOX],
  "GET /inboxes/{inbox_id}/events": [INBOX],
};

function expectedPath(template: string, args: string[]): string {
  const rest = [...args];
  return template.replace(/\{[^}]+\}/g, () => encodeURIComponent(rest.shift() ?? "?"));
}

const ERROR_STATUSES = [422, 404, 403, 401, 409, 400] as const;
const ERROR_CLASS: Record<number, typeof BillionSendError> = {
  422: ValidationError,
  400: ValidationError,
  404: NotFoundError,
  403: PermissionDeniedError,
  401: AuthenticationError,
  409: ConflictError,
};

describe("operation coverage", () => {
  const { mock, client } = useContractMock();
  const reached = new Set<string>();

  it("has exactly one SDK call per operation in the snapshot", () => {
    const table = new Set(Object.keys(CALLS));
    expect(
      [...OPERATION_KEYS].filter((key) => !table.has(key)),
      "operations without an SDK call",
    ).toEqual([]);
    expect(
      [...table].filter((key) => !OPERATION_KEYS.has(key)),
      "SDK calls for unknown operations",
    ).toEqual([]);
    expect(table.size).toBe(OPERATION_KEYS.size);
  });

  it("names each method after its operation's operationId", () => {
    const bs = client() as unknown as Record<string, unknown>;
    const missing = [...OPERATION_KEYS].filter((key) => {
      const id = operation(key).operationId;
      if (!id) return true;
      const target = id.split(".").reduce<unknown>((at, name) => (at as Record<string, unknown>)?.[name], bs);
      return typeof target !== "function";
    });
    expect(missing, "operations whose operationId is not an SDK method").toEqual([]);
  });

  it("gives every cursor-paginated list an iterator beside its method", () => {
    const bs = client() as unknown as Record<string, unknown>;
    const cursorLists = [...OPERATION_KEYS].filter((key) =>
      (operation(key).parameters ?? []).some(
        (p) =>
          p.in === "query" &&
          p.name === "after" &&
          // The calendar's `after` and `before` are the ends of a time window, not a cursor.
          (p.schema as { format?: string } | undefined)?.format !== "date-time",
      ),
    );
    expect(cursorLists.length).toBeGreaterThan(0);
    const missing = cursorLists.filter((key) => {
      const path = (operation(key).operationId ?? "").split(".");
      const method = path.pop() ?? "";
      const owner = path.reduce<unknown>((at, name) => (at as Record<string, unknown>)?.[name], bs);
      return typeof (owner as Record<string, unknown> | undefined)?.[`${method}All`] !== "function";
    });
    expect(missing, "cursor lists without a listAll / searchAll").toEqual([]);
  });

  describe.each(Object.entries(CALLS))("%s", (key, call) => {
    it("sends the request the document describes and returns its answer", async () => {
      const result = await call(client());
      expect(mock.violations).toEqual([]);
      expect(mock.hits.map((hit) => hit.key)).toEqual([key]);
      reached.add(key);
      const hit = mock.hits[0];
      if (!hit) throw new Error("no hit");
      const op = operation(key);
      const status = successStatus(op);
      const expected = EXPECT[key] ?? {};

      // The request: method, the path with each id in its own place, query, body and headers.
      expect(hit.method).toBe(op.method);
      expect(hit.url.pathname).toBe(expectedPath(op.path, PATH_ARGS[key] ?? [ID, ID2, ID3]));
      expect(Object.fromEntries(hit.url.searchParams)).toEqual(expected.query ?? {});
      if (op.requestBody?.content["application/json"] && hit.body !== undefined) {
        expect(hit.body).toEqual("body" in expected ? expected.body : sampleBody(key));
      }
      // The document, not the SDK, says which operations take an Idempotency-Key.
      const declaresKey = op.parameters.some((p) => p.in === "header" && p.name === "Idempotency-Key");
      expect(hit.headers["idempotency-key"] !== undefined, "Idempotency-Key sent").toBe(declaresKey);
      if (expected.idempotencyKey) expect(hit.headers["idempotency-key"]).toBe(expected.idempotencyKey);
      for (const [name, value] of Object.entries(expected.headers ?? {})) {
        expect(hit.headers[name], name).toBe(value);
      }
      // The document says which operations take no key (an empty `security`); only those go without one.
      const keyless = op.security !== undefined && op.security.length === 0;
      expect(hit.headers.authorization).toBe(keyless ? undefined : `Bearer ${API_KEY}`);

      // The answer.
      if (result.data instanceof EventStream) {
        const events = [];
        for await (const event of result.data) events.push(event);
        expect(events.map((e) => e.event)).toEqual(["inbox.email.received"]);
        return;
      }
      if (status === undefined) {
        // The document declares only error answers for this operation.
        expect(result.data).toBeNull();
        expect(result.error).toEqual(hit.response);
        return;
      }
      expect(result.error).toBeNull();
      // The SDK hands the parsed JSON over untouched (the mock's answer is built from the schema).
      expect(result.data).toEqual(hit.response);
      expect(result.headers?.["x-request-id"]).toBe("req_mock");
      expect(
        schemaErrors(
          pointerOf(op, "responses", status, "content", "application/json", "schema"),
          result.data,
        ),
      ).toBeNull();
    });

    // Every operation lists the refusals it can answer; the SDK turns the first one that is final into
    // its error class with the API's own name, message, status and request id.
    const refusal = ERROR_STATUSES.find((code) => operation(key).responses[String(code)]);
    it.skipIf(
      refusal === undefined ||
        key.startsWith("GET /inboxes/events") ||
        key === "GET /inboxes/{inbox_id}/events",
    )(
      `turns the ${refusal} the document lists into ${refusal ? ERROR_CLASS[refusal]?.name : "?"}`,
      async () => {
        if (refusal === undefined) return;
        const body = { statusCode: refusal, name: `refused_${refusal}`, message: `Refused with ${refusal}` };
        mock.reply(key, { status: refusal, body, headers: { "x-request-id": "req_fail" } });
        const result = await call(client({ maxRetries: 0 }));
        expect(result.data).toBeNull();
        expect(result.error).toBeInstanceOf(ERROR_CLASS[refusal] as typeof BillionSendError);
        expect(result.error?.toJSON()).toEqual({ ...body, requestId: "req_fail" });
        expect(mock.hits).toHaveLength(1);
      },
    );
    // A 429 is answered before the API writes anything, so every operation is repeated after one, a
    // POST or a PATCH without an Idempotency-Key included, and the SDK waits what Retry-After asks.
    // (An event stream reconnects by its own rules: test/sse.test.ts.)
    it.skipIf(key.startsWith("GET /inboxes/events") || key === "GET /inboxes/{inbox_id}/events")(
      "repeats the request after a 429 with Retry-After",
      async () => {
        const body = { statusCode: 429, name: "rate_limit_exceeded", message: "Slow down" };
        mock.reply(key, { status: 429, body, headers: { "retry-after": "0" } });
        const result = await call(client({ maxRetries: 1 }));
        expect(result.error, "the repeated request succeeds").toBeNull();
        expect(mock.hits.map((hit) => hit.status)).toEqual([
          429,
          Number(successStatus(operation(key)) ?? 200),
        ]);
        expect(mock.hits.map((hit) => `${hit.method} ${hit.url.pathname}`)).toEqual(
          Array(2).fill(`${operation(key).method} ${mock.hits[0]?.url.pathname}`),
        );
      },
    );
  });

  it("reached every operation of the snapshot, and nothing else", () => {
    expect([...OPERATION_KEYS].filter((key) => !reached.has(key))).toEqual([]);
    expect([...reached].filter((key) => !OPERATION_KEYS.has(key))).toEqual([]);
  });
});
