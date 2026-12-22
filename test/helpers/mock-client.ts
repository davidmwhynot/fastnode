import { vi } from "vitest";
import type { RequestClient } from "../../src/client/request.js";

/**
 * Creates a mock RequestClient where every method is a vi.fn().
 * No real HTTP calls are made. Each test configures return values as needed.
 */
export function createMockHttp(): RequestClient & {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
  list: ReturnType<typeof vi.fn>;
  all: ReturnType<typeof vi.fn>;
  paginate: ReturnType<typeof vi.fn>;
  request: ReturnType<typeof vi.fn>;
  buildListParams: ReturnType<typeof vi.fn>;
} {
  return {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(),
    all: vi.fn(),
    paginate: vi.fn(),
    request: vi.fn(),
    buildListParams: vi.fn().mockReturnValue({}),
  } as unknown as RequestClient & {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    all: ReturnType<typeof vi.fn>;
    paginate: ReturnType<typeof vi.fn>;
    request: ReturnType<typeof vi.fn>;
    buildListParams: ReturnType<typeof vi.fn>;
  };
}
