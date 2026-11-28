import type { RequestOptions } from "../core.js";
import { paginate } from "../pagination.js";
import { Resource } from "../resource.js";
import type { ListItem, QueryParams, RequestBody } from "../types.js";

export class BillingPlans extends Resource {
  /** `GET /billing/plans`: the plans, their prices and limits. */
  list(options?: RequestOptions) {
    return this.core.request("get", "/billing/plans", { options });
  }
}

export class BillingPlan extends Resource {
  /** `POST /billing/plan`: moves the team to another plan. */
  change(payload: RequestBody<"/billing/plan", "post">, options?: RequestOptions) {
    return this.core.request("post", "/billing/plan", { body: payload, options });
  }
}

export class BillingOverage extends Resource {
  /** `PUT /billing/overage`: sets how the team's usage beyond its plan is handled. */
  set(payload: RequestBody<"/billing/overage", "put">, options?: RequestOptions) {
    return this.core.request("put", "/billing/overage", { body: payload, options });
  }
}

export class BillingAddons extends Resource {
  /** `PUT /billing/addons`: sets the add-on packs the team holds. */
  set(payload: RequestBody<"/billing/addons", "put">, options?: RequestOptions) {
    return this.core.request("put", "/billing/addons", { body: payload, options });
  }
}

export class BillingSubscription extends Resource {
  /** `POST /billing/cancel`: ends the subscription when the period already paid for ends. */
  cancel(options?: RequestOptions) {
    return this.core.request("post", "/billing/cancel", { options });
  }

  /** `POST /billing/resume`: takes a cancellation back. */
  resume(options?: RequestOptions) {
    return this.core.request("post", "/billing/resume", { options });
  }
}

export class BillingPortal extends Resource {
  /** `POST /billing/portal`: a link to the billing portal, where the payment method is managed. */
  create(options?: RequestOptions) {
    return this.core.request("post", "/billing/portal", { options });
  }
}

export class BillingInvoices extends Resource {
  /** `GET /billing/invoices`: newest first; needs the owner or admin role. */
  list(params?: QueryParams<"/billing/invoices", "get">, options?: RequestOptions) {
    return this.core.request("get", "/billing/invoices", { query: params, options });
  }

  /** Every invoice, fetched page by page. */
  listAll(
    params?: QueryParams<"/billing/invoices", "get">,
    options?: RequestOptions,
  ): AsyncGenerator<ListItem<"/billing/invoices">, void, undefined> {
    return paginate((cursor) => this.list({ ...params, ...cursor }, options), params);
  }
}

export class Billing extends Resource {
  readonly plans: BillingPlans = new BillingPlans(this.core);
  readonly plan: BillingPlan = new BillingPlan(this.core);
  readonly overage: BillingOverage = new BillingOverage(this.core);
  readonly addons: BillingAddons = new BillingAddons(this.core);
  readonly subscription: BillingSubscription = new BillingSubscription(this.core);
  readonly portal: BillingPortal = new BillingPortal(this.core);
  readonly invoices: BillingInvoices = new BillingInvoices(this.core);

  /** `GET /billing`: the team's plan, usage and limits. */
  get(options?: RequestOptions) {
    return this.core.request("get", "/billing", { options });
  }
}

export class TeamMembers extends Resource {
  /** `GET /team/members` */
  list(options?: RequestOptions) {
    return this.core.request("get", "/team/members", { options });
  }

  /** `PATCH /team/members/{user_id}` */
  update(userId: string, payload: RequestBody<"/team/members/{user_id}", "patch">, options?: RequestOptions) {
    return this.core.request("patch", "/team/members/{user_id}", {
      path: { user_id: userId },
      body: payload,
      options,
    });
  }

  /** `DELETE /team/members/{user_id}` */
  remove(userId: string, options?: RequestOptions) {
    return this.core.request("delete", "/team/members/{user_id}", { path: { user_id: userId }, options });
  }
}

export class TeamInvitations extends Resource {
  /** `GET /team/invitations` */
  list(options?: RequestOptions) {
    return this.core.request("get", "/team/invitations", { options });
  }

  /** `POST /team/invitations` */
  create(payload: RequestBody<"/team/invitations", "post">, options?: RequestOptions) {
    return this.core.request("post", "/team/invitations", { body: payload, options });
  }

  /** `DELETE /team/invitations/{id}` */
  revoke(id: string, options?: RequestOptions) {
    return this.core.request("delete", "/team/invitations/{id}", { path: { id }, options });
  }

  /** `POST /team/invitations/{id}/send-again` */
  sendAgain(id: string, options?: RequestOptions) {
    return this.core.request("post", "/team/invitations/{id}/send-again", { path: { id }, options });
  }
}

export class Team extends Resource {
  readonly members: TeamMembers = new TeamMembers(this.core);
  readonly invitations: TeamInvitations = new TeamInvitations(this.core);

  /** `GET /team` */
  get(options?: RequestOptions) {
    return this.core.request("get", "/team", { options });
  }

  /** `PATCH /team` */
  update(payload: RequestBody<"/team", "patch">, options?: RequestOptions) {
    return this.core.request("patch", "/team", { body: payload, options });
  }
}

export class NotificationPreferences extends Resource {
  /** `PUT /notifications/preferences` */
  set(payload: RequestBody<"/notifications/preferences", "put">, options?: RequestOptions) {
    return this.core.request("put", "/notifications/preferences", { body: payload, options });
  }
}

export class NotificationAddresses extends Resource {
  /** `POST /notifications/addresses` */
  add(payload: RequestBody<"/notifications/addresses", "post">, options?: RequestOptions) {
    return this.core.request("post", "/notifications/addresses", { body: payload, options });
  }

  /** `POST /notifications/addresses/{id}/send-again`: sends the confirmation again. */
  sendAgain(id: string, options?: RequestOptions) {
    return this.core.request("post", "/notifications/addresses/{id}/send-again", { path: { id }, options });
  }

  /** `DELETE /notifications/addresses/{id}` */
  remove(id: string, options?: RequestOptions) {
    return this.core.request("delete", "/notifications/addresses/{id}", { path: { id }, options });
  }
}

export class Notifications extends Resource {
  readonly preferences: NotificationPreferences = new NotificationPreferences(this.core);
  readonly addresses: NotificationAddresses = new NotificationAddresses(this.core);

  /** `GET /notifications`: the team's notification preferences and addresses. */
  get(options?: RequestOptions) {
    return this.core.request("get", "/notifications", { options });
  }
}

export class Exports extends Resource {
  /** `POST /exports`: starts an export. */
  create(payload: RequestBody<"/exports", "post">, options?: RequestOptions) {
    return this.core.request("post", "/exports", { body: payload, options });
  }

  /** `GET /exports/{id}` */
  get(id: string, options?: RequestOptions) {
    return this.core.request("get", "/exports/{id}", { path: { id }, options });
  }
}
