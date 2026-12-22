import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse } from "../client/types.js";

/**
 * TestFlight / Xcode build metrics. Exposes perf & crash stats per build.
 * Wraps `/v1/builds/{id}/perfPowerMetrics` and
 * `/v1/builds/{id}/diagnosticSignatures`.
 */
export interface PerfPowerMetricAttributes {
  metricCategory?: string | null;
  platform?: string | null;
  datasets?: unknown[] | null;
}

export type PerfPowerMetric = JsonApiResource<
  "perfPowerMetrics",
  PerfPowerMetricAttributes
>;

export interface DiagnosticSignatureAttributes {
  signature?: string | null;
  weight?: number | null;
  diagnosticType?: string | null;
}

export type DiagnosticSignature = JsonApiResource<
  "diagnosticSignatures",
  DiagnosticSignatureAttributes
>;

export class XcodeMetricsResource {
  constructor(private http: RequestClient) {}

  async getPerfPowerMetrics(buildId: string): Promise<PerfPowerMetric[]> {
    const response = await this.http.get<{ data: PerfPowerMetric[] }>(
      `/v1/builds/${buildId}/perfPowerMetrics`
    );
    return response.data;
  }

  async getDiagnosticSignatures(buildId: string): Promise<DiagnosticSignature[]> {
    const response = await this.http.get<{ data: DiagnosticSignature[] }>(
      `/v1/builds/${buildId}/diagnosticSignatures`
    );
    return response.data;
  }

  async getPerfPowerMetric(id: string): Promise<PerfPowerMetric> {
    const response = await this.http.get<JsonApiResponse<PerfPowerMetric>>(
      `/v1/perfPowerMetrics/${id}`
    );
    return response.data;
  }

  async getDiagnosticSignature(id: string): Promise<DiagnosticSignature> {
    const response = await this.http.get<JsonApiResponse<DiagnosticSignature>>(
      `/v1/diagnosticSignatures/${id}`
    );
    return response.data;
  }
}
