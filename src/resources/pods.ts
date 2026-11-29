import type { RequestOptions } from "../core.js";
import { paginate } from "../pagination.js";
import { Resource } from "../resource.js";
import type { ListItem, QueryParams, RequestBody } from "../types.js";

export class PodUsage extends Resource {
  /** `GET /pods/{pod_id}/usage`: the pod's counts for today and its limits. */
  get(podId: string, options?: RequestOptions) {
    return this.core.request("get", "/pods/{pod_id}/usage", { path: { pod_id: podId }, options });
  }
}

export class Pods extends Resource {
  readonly usage: PodUsage = new PodUsage(this.core);

  /** `POST /pods`: a repeat with the same `client_id` answers the live pod unchanged (200 instead of 201). */
  create(payload: RequestBody<"/pods", "post">, options?: RequestOptions) {
    return this.core.request("post", "/pods", { body: payload, options });
  }

  /** `GET /pods`: `client_id` finds the pod you created for one of your own customers. */
  list(params?: QueryParams<"/pods", "get">, options?: RequestOptions) {
    return this.core.request("get", "/pods", { query: params, options });
  }

  /** Every pod, fetched page by page. */
  listAll(
    params?: QueryParams<"/pods", "get">,
    options?: RequestOptions,
  ): AsyncGenerator<ListItem<"/pods">, void, undefined> {
    return paginate((cursor) => this.list({ ...params, ...cursor }, options), params);
  }

  /** `GET /pods/{pod_id}` */
  get(podId: string, options?: RequestOptions) {
    return this.core.request("get", "/pods/{pod_id}", { path: { pod_id: podId }, options });
  }

  /** `PATCH /pods/{pod_id}` */
  update(podId: string, payload: RequestBody<"/pods/{pod_id}", "patch">, options?: RequestOptions) {
    return this.core.request("patch", "/pods/{pod_id}", { path: { pod_id: podId }, body: payload, options });
  }

  /** `DELETE /pods/{pod_id}`: answers `202`; the pod's resources are taken apart in the background. */
  delete(podId: string, options?: RequestOptions) {
    return this.core.request("delete", "/pods/{pod_id}", { path: { pod_id: podId }, options });
  }
}
