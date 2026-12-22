import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AppStoreConnectClient } from "../../src/client/index.js";
import type { Certificate } from "../../src/types/index.js";

// Mock child_process
vi.mock("node:child_process", () => ({
  execFile: vi.fn((_cmd: string, _args: string[], cb: Function) =>
    cb(null, "", "")
  ),
}));

// Mock node:fs/promises
vi.mock("node:fs/promises", () => ({
  writeFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
  unlink: vi.fn().mockResolvedValue(undefined),
}));

// Mock CSR generation
vi.mock("../../src/cert/csr.js", () => ({
  generateCSR: vi.fn().mockResolvedValue({
    csr: "-----BEGIN CERTIFICATE REQUEST-----\nMOCK\n-----END CERTIFICATE REQUEST-----",
    privateKey:
      "-----BEGIN PRIVATE KEY-----\nMOCK_KEY\n-----END PRIVATE KEY-----",
  }),
}));

import {
  findValidCertificates,
  createCertificate,
  revokeCertificate,
  downloadCertificate,
  revokeExpiredCertificates,
} from "../../src/cert/cert.js";

function makeCert(
  id: string,
  expirationDate: string,
  type: string = "IOS_DISTRIBUTION"
): Certificate {
  return {
    id,
    type: "certificates",
    attributes: {
      certificateContent: Buffer.from("CERT_CONTENT_" + id).toString("base64"),
      displayName: "Test Cert " + id,
      expirationDate,
      name: "Test Cert",
      platform: "IOS",
      serialNumber: "ABC123" + id,
      certificateType: type as any,
      requesterEmail: null,
      requesterFirstName: null,
      requesterLastName: null,
    },
  };
}

function futureDate(days: number = 365): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function pastDate(days: number = 30): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function createMockClient() {
  return {
    certificates: {
      list: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(makeCert("1", futureDate())),
      create: vi.fn().mockResolvedValue(makeCert("new-1", futureDate())),
      revoke: vi.fn().mockResolvedValue(undefined),
    },
    profiles: {
      list: vi.fn().mockResolvedValue([]),
      get: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
    bundleIds: {
      find: vi.fn(),
      create: vi.fn(),
      get: vi.fn(),
    },
    devices: { list: vi.fn().mockResolvedValue([]) },
    apps: { findByBundleId: vi.fn() },
    capabilities: { enable: vi.fn(), disable: vi.fn(), listForBundleId: vi.fn() },
    http: { post: vi.fn() },
  } as unknown as AppStoreConnectClient;
}

describe("cert module", () => {
  let client: AppStoreConnectClient;

  beforeEach(() => {
    vi.clearAllMocks();
    client = createMockClient();
  });

  // ──────────────────────────────────────────────────────────────────────────
  // findValidCertificates
  // ──────────────────────────────────────────────────────────────────────────
  describe("findValidCertificates", () => {
    it("returns only non-expired certificates", async () => {
      const valid = makeCert("v1", futureDate());
      const expired = makeCert("e1", pastDate());
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        valid,
        expired,
      ]);

      const result = await findValidCertificates({ client });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("v1");
    });

    it("returns empty array when all certs are expired", async () => {
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        makeCert("e1", pastDate()),
        makeCert("e2", pastDate(60)),
      ]);

      const result = await findValidCertificates({ client });
      expect(result).toHaveLength(0);
    });

    it("uses IOS_DISTRIBUTION type by default", async () => {
      await findValidCertificates({ client });
      expect(client.certificates.list).toHaveBeenCalledWith({
        filter: { certificateType: ["IOS_DISTRIBUTION"] },
        limit: 200,
      });
    });

    it("uses IOS_DEVELOPMENT when development=true", async () => {
      await findValidCertificates({ client, development: true });
      expect(client.certificates.list).toHaveBeenCalledWith({
        filter: { certificateType: ["IOS_DEVELOPMENT"] },
        limit: 200,
      });
    });

    it("uses MAC_APP_DISTRIBUTION for macos platform", async () => {
      await findValidCertificates({ client, platform: "macos" });
      expect(client.certificates.list).toHaveBeenCalledWith({
        filter: { certificateType: ["MAC_APP_DISTRIBUTION"] },
        limit: 200,
      });
    });

    it("uses MAC_APP_DEVELOPMENT for macos + development", async () => {
      await findValidCertificates({
        client,
        platform: "macos",
        development: true,
      });
      expect(client.certificates.list).toHaveBeenCalledWith({
        filter: { certificateType: ["MAC_APP_DEVELOPMENT"] },
        limit: 200,
      });
    });

    it("uses explicit type when provided", async () => {
      await findValidCertificates({ client, type: "DEVELOPER_ID_APPLICATION" });
      expect(client.certificates.list).toHaveBeenCalledWith({
        filter: { certificateType: ["DEVELOPER_ID_APPLICATION"] },
        limit: 200,
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // createCertificate
  // ──────────────────────────────────────────────────────────────────────────
  describe("createCertificate", () => {
    it("returns existing cert when not forced and valid cert exists", async () => {
      const existing = makeCert("existing-1", futureDate());
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        existing,
      ]);

      const result = await createCertificate({ client });
      expect(result.certificate.id).toBe("existing-1");
      expect(result.privateKey).toBe("");
      expect(client.certificates.create).not.toHaveBeenCalled();
    });

    it("writes cert file when existing cert found with outputDir", async () => {
      const { writeFile, mkdir } = await import("node:fs/promises");
      const existing = makeCert("existing-1", futureDate());
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        existing,
      ]);

      const result = await createCertificate({
        client,
        outputDir: "/tmp/certs",
      });
      expect(mkdir).toHaveBeenCalledWith("/tmp/certs", { recursive: true });
      expect(writeFile).toHaveBeenCalled();
      expect(result.certPath).toBe("/tmp/certs/existing-1.cer");
    });

    it("creates new cert when force=true even if valid cert exists", async () => {
      const existing = makeCert("existing-1", futureDate());
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        existing,
      ]);

      const result = await createCertificate({ client, force: true });
      expect(client.certificates.create).toHaveBeenCalled();
      expect(result.certificate.id).toBe("new-1");
      expect(result.privateKey).toContain("MOCK_KEY");
    });

    it("creates new cert when no valid cert exists", async () => {
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        makeCert("e1", pastDate()),
      ]);

      const result = await createCertificate({ client });
      expect(client.certificates.create).toHaveBeenCalledWith({
        certificateType: "IOS_DISTRIBUTION",
        csrContent: expect.stringContaining("CERTIFICATE REQUEST"),
      });
      expect(result.certificate.id).toBe("new-1");
    });

    it("writes cert and p12 files when outputDir provided on new cert", async () => {
      const { writeFile, mkdir } = await import("node:fs/promises");
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue(
        []
      );

      const result = await createCertificate({
        client,
        outputDir: "/tmp/certs",
      });
      expect(mkdir).toHaveBeenCalledWith("/tmp/certs", { recursive: true });
      expect(result.certPath).toBe("/tmp/certs/new-1.cer");
      expect(result.p12Path).toBe("/tmp/certs/new-1.p12");
      // writeFile called for both cer and p12
      expect(writeFile).toHaveBeenCalledTimes(2);
    });

    it("imports to keychain on darwin with keychainPath", async () => {
      // Force platform to darwin for this test
      const originalPlatform = process.platform;
      Object.defineProperty(process, "platform", { value: "darwin" });

      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue(
        []
      );

      await createCertificate({
        client,
        force: true,
        keychainPath: "/tmp/keychain.keychain",
      });

      const { writeFile } = await import("node:fs/promises");
      // importToKeychain writes a temp file + the security import call
      expect(writeFile).toHaveBeenCalled();

      Object.defineProperty(process, "platform", { value: originalPlatform });
    });

    it("imports to keychain with password sets partition list", async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, "platform", { value: "darwin" });

      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue(
        []
      );

      await createCertificate({
        client,
        force: true,
        keychainPath: "/tmp/keychain.keychain",
        keychainPassword: "testpass",
      });

      // execFile should be called twice: import + set-key-partition-list
      const { execFile } = await import("node:child_process");
      expect(execFile).toHaveBeenCalledTimes(2);

      Object.defineProperty(process, "platform", { value: originalPlatform });
    });

    it("skips keychain import on non-darwin platforms", async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, "platform", { value: "linux" });

      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue(
        []
      );

      await createCertificate({
        client,
        force: true,
        keychainPath: "/tmp/keychain.keychain",
      });

      const { execFile } = await import("node:child_process");
      // No security import calls on linux
      expect(execFile).not.toHaveBeenCalled();

      Object.defineProperty(process, "platform", { value: originalPlatform });
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // revokeCertificate
  // ──────────────────────────────────────────────────────────────────────────
  describe("revokeCertificate", () => {
    it("delegates to client.certificates.revoke", async () => {
      await revokeCertificate(client, "cert-123");
      expect(client.certificates.revoke).toHaveBeenCalledWith("cert-123");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // downloadCertificate
  // ──────────────────────────────────────────────────────────────────────────
  describe("downloadCertificate", () => {
    it("returns decoded certificate content", async () => {
      const cert = makeCert("dl-1", futureDate());
      (client.certificates.get as ReturnType<typeof vi.fn>).mockResolvedValue(
        cert
      );

      const result = await downloadCertificate(client, "dl-1");
      expect(result).toBeInstanceOf(Buffer);
      expect(result.toString()).toBe("CERT_CONTENT_dl-1");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // revokeExpiredCertificates
  // ──────────────────────────────────────────────────────────────────────────
  describe("revokeExpiredCertificates", () => {
    it("revokes expired certs and returns count", async () => {
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        makeCert("v1", futureDate()),
        makeCert("e1", pastDate()),
        makeCert("e2", pastDate(60)),
      ]);

      const count = await revokeExpiredCertificates({ client });
      expect(count).toBe(2);
      expect(client.certificates.revoke).toHaveBeenCalledWith("e1");
      expect(client.certificates.revoke).toHaveBeenCalledWith("e2");
      expect(client.certificates.revoke).not.toHaveBeenCalledWith("v1");
    });

    it("returns 0 when no expired certs exist", async () => {
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        makeCert("v1", futureDate()),
      ]);

      const count = await revokeExpiredCertificates({ client });
      expect(count).toBe(0);
    });

    it("ignores revocation failures for already-revoked certs", async () => {
      (client.certificates.list as ReturnType<typeof vi.fn>).mockResolvedValue([
        makeCert("e1", pastDate()),
        makeCert("e2", pastDate()),
      ]);
      (
        client.certificates.revoke as ReturnType<typeof vi.fn>
      ).mockRejectedValueOnce(new Error("Already revoked"));

      const count = await revokeExpiredCertificates({ client });
      // First revoke fails, second succeeds
      expect(count).toBe(1);
    });

    it("uses correct certificate types based on options", async () => {
      await revokeExpiredCertificates({ client, platform: "macos" });
      expect(client.certificates.list).toHaveBeenCalledWith({
        filter: { certificateType: ["MAC_APP_DISTRIBUTION"] },
      });
    });
  });
});
