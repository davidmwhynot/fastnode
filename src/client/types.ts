// ── JSON:API Envelope Types ────────────────────────────────────────────────

export interface JsonApiResource<T extends string = string, A = Record<string, unknown>> {
  id: string;
  type: T;
  attributes: A;
  relationships?: Record<string, JsonApiRelationship>;
  links?: { self?: string };
}

export interface JsonApiRelationship {
  data: { type: string; id: string } | Array<{ type: string; id: string }> | null;
  links?: { self?: string; related?: string };
}

export interface JsonApiResponse<T = JsonApiResource> {
  data: T;
  included?: JsonApiResource[];
  links?: {
    self?: string;
    next?: string;
    first?: string;
  };
  meta?: {
    paging?: {
      total: number;
      limit: number;
    };
  };
}

export interface JsonApiListResponse<T = JsonApiResource> {
  data: T[];
  included?: JsonApiResource[];
  links?: {
    self?: string;
    next?: string;
    first?: string;
  };
  meta?: {
    paging?: {
      total: number;
      limit: number;
    };
  };
}

export interface JsonApiErrorResponse {
  errors: JsonApiError[];
}

export interface JsonApiError {
  id?: string;
  status: string;
  code: string;
  title: string;
  detail: string;
  source?: {
    pointer?: string;
    parameter?: string;
  };
}

// ── Request Types ──────────────────────────────────────────────────────────

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  params?: Record<string, string | string[] | number | undefined>;
  headers?: Record<string, string>;
}

export interface ListParams {
  filter?: Record<string, string | string[]>;
  include?: string;
  fields?: Record<string, string>;
  limit?: number;
  sort?: string;
  cursor?: string;
}

// ── Client Config ──────────────────────────────────────────────────────────

export interface AppStoreConnectConfig {
  keyId: string;
  /** Issuer ID. When absent, the key is treated as an individual key (JWT sub='user'). */
  issuerId?: string;
  privateKey: string;
  enterprise?: boolean;
  tokenDuration?: number;
}
