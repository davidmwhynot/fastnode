import { describe, it, expect } from "vitest";
import { encrypt, decrypt, encryptV2, decryptV2, decryptV1 } from "../../src/match/encryption.js";

describe("Match Encryption", () => {
  const password = "test-password-123";

  describe("V2 (AES-256-GCM)", () => {
    it("round-trips encrypt/decrypt", () => {
      const original = Buffer.from("Hello, World! This is a test of signing asset encryption.");
      const encrypted = encryptV2(original, password);
      const decrypted = decryptV2(encrypted, password);
      expect(decrypted.toString()).toBe(original.toString());
    });

    it("produces different ciphertext each time (random salt)", () => {
      const data = Buffer.from("same data");
      const enc1 = encryptV2(data, password);
      const enc2 = encryptV2(data, password);
      expect(enc1.toString()).not.toBe(enc2.toString());
    });

    it("fails with wrong password", () => {
      const data = Buffer.from("secret");
      const encrypted = encryptV2(data, password);
      expect(() => decryptV2(encrypted, "wrong-password")).toThrow();
    });

    it("handles empty data", () => {
      const data = Buffer.from("");
      const encrypted = encryptV2(data, password);
      const decrypted = decryptV2(encrypted, password);
      expect(decrypted.toString()).toBe("");
    });

    it("handles large data (1MB)", () => {
      const data = Buffer.alloc(1024 * 1024, 0x42);
      const encrypted = encryptV2(data, password);
      const decrypted = decryptV2(encrypted, password);
      expect(decrypted.length).toBe(data.length);
      expect(decrypted.equals(data)).toBe(true);
    });

    it("handles binary data", () => {
      const data = Buffer.from([0x00, 0x01, 0xff, 0xfe, 0x80, 0x7f]);
      const encrypted = encryptV2(data, password);
      const decrypted = decryptV2(encrypted, password);
      expect(decrypted.equals(data)).toBe(true);
    });
  });

  describe("auto-detect decrypt", () => {
    it("auto-detects V2 format", () => {
      const data = Buffer.from("auto-detect test");
      const encrypted = encrypt(data, password);
      const decrypted = decrypt(encrypted, password);
      expect(decrypted.toString()).toBe("auto-detect test");
    });
  });

  describe("encrypt/decrypt convenience functions", () => {
    it("round-trips through encrypt → decrypt", () => {
      const original = Buffer.from("This is a .cer file content");
      const encrypted = encrypt(original, password);
      const decrypted = decrypt(encrypted, password);
      expect(decrypted.toString()).toBe(original.toString());
    });

    it("encrypts using V2 by default", () => {
      const data = Buffer.from("test");
      const encrypted = encrypt(data, password);
      // V2 format: base64 of "match_encrypted_v2__" prefix
      const decoded = Buffer.from(encrypted.toString("utf-8"), "base64");
      expect(decoded.toString("utf-8").startsWith("match_encrypted_v2__")).toBe(true);
    });
  });
});
