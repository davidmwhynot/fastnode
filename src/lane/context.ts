export class LaneContext {
  private values = new Map<string, unknown>();
  readonly platform: string | null;
  readonly laneName: string;
  readonly env: Record<string, string | undefined>;

  constructor(platform: string | null, laneName: string) {
    this.platform = platform;
    this.laneName = laneName;
    this.env = process.env as Record<string, string | undefined>;
  }

  get<T = unknown>(key: string): T | undefined {
    return this.values.get(key) as T | undefined;
  }

  set(key: string, value: unknown): void {
    this.values.set(key, value);
  }

  has(key: string): boolean {
    return this.values.has(key);
  }

  toRecord(): Record<string, unknown> {
    return Object.fromEntries(this.values);
  }
}
