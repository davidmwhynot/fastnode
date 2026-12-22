/**
 * SRP (Secure Remote Password) implementation
 * 1:1 port of the fastlane-sirp Ruby gem
 * Used for Apple ID authentication
 */

import { createHash, randomBytes, pbkdf2Sync } from "node:crypto";

// ── RFC 5054 SRP Group Parameters ──────────────────────────────────────────

// Copied exactly from fastlane-sirp parameters.rb (2048-bit group)
const N_2048 = BigInt(
  "0x" +
  "AC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050" +
  "A37329CBB4A099ED8193E0757767A13DD52312AB4B03310DCD7F48A9DA04FD50" +
  "E8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B8" +
  "55F97993EC975EEAA80D740ADBF4FF747359D041D5C33EA71D281E446B14773B" +
  "CA97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F87748" +
  "544523B524B0D57D5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6" +
  "AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB" +
  "694B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73"
);
const g_2048 = 2n;

// ── Utility Functions ──────────────────────────────────────────────────────

function numToHex(num: bigint): string {
  let hex = num.toString(16);
  if (hex.length % 2 !== 0) hex = "0" + hex;
  return hex.toLowerCase();
}

function hexToBytes(hex: string): Buffer {
  return Buffer.from(hex, "hex");
}

function shaHex(h: string, algorithm: string): string {
  return createHash(algorithm).update(hexToBytes(h)).digest("hex");
}

function shaStr(s: string, algorithm: string): string {
  return createHash(algorithm).update(s).digest("hex");
}

function modExp(base: bigint, exp: bigint, mod: bigint): bigint {
  if (mod === 1n) return 0n;
  let result = 1n;
  base = base % mod;
  while (exp > 0n) {
    if (exp % 2n === 1n) {
      result = (result * base) % mod;
    }
    exp = exp / 2n;
    base = (base * base) % mod;
  }
  return result;
}

function H(algorithm: string, n: bigint, ...args: (bigint | string | undefined)[]): bigint {
  const nHex = numToHex(n);
  // Must match Ruby: nlen = 2 * ((('%x' % [n]).length * 4 + 7) >> 3)
  // Use floor division (>>3), NOT ceiling
  const nlen = 2 * (((nHex.length * 4 + 7) >> 3));

  let hashin = "";
  for (const s of args) {
    if (s === undefined) continue;
    const shex = typeof s === "string" ? s : numToHex(s);
    if (shex.length > nlen) {
      throw new Error("Bit width does not match - client uses different prime");
    }
    hashin += "0".repeat(nlen - shex.length) + shex;
  }

  const hashed = shaHex(hashin, algorithm);
  return BigInt("0x" + hashed) % n;
}

// ── SRP Client ─────────────────────────────────────────────────────────────

export class SRPClient {
  private N: bigint;
  private g: bigint;
  private hashAlg: string;
  private k: bigint;
  private a: bigint;
  A: string;
  private S: string | null = null;
  private K: string | null = null;
  M: string | null = null;
  H_AMK: string | null = null;

  constructor(group: number = 2048) {
    if (group !== 2048) throw new Error("Only 2048-bit group is supported");
    this.N = N_2048;
    this.g = g_2048;
    this.hashAlg = "sha256";
    this.k = H(this.hashAlg, this.N, this.N, this.g);
    // Generate random 'a'
    this.a = BigInt("0x" + randomBytes(256).toString("hex"));
    // Compute A = g^a mod N
    this.A = numToHex(modExp(this.g, this.a, this.N));
  }

  startAuthentication(): string {
    return this.A;
  }

  processChallenge(
    username: string,
    password: string, // hex-encoded encrypted password
    xsalt: string,    // hex
    xbb: string,      // hex
    isPasswordEncrypted: boolean = false
  ): string | false {
    const bb = BigInt("0x" + xbb);

    // SRP-6a safety check
    if (bb % this.N === 0n) return false;

    let x: bigint;
    if (isPasswordEncrypted) {
      x = this.calcXHex(password, xsalt);
    } else {
      x = this.calcX(username, password, xsalt);
    }

    const u = H(this.hashAlg, this.N, this.A, xbb);
    if (u === 0n) return false;

    // S = (B - k * g^x) ^ (a + u*x) mod N
    const gx = modExp(this.g, x, this.N);
    let base = (bb - this.k * gx) % this.N;
    if (base < 0n) base += this.N;
    const exp = this.a + x * u;
    this.S = numToHex(modExp(base, exp, this.N));
    this.K = shaHex(this.S, this.hashAlg);

    // M = H(H(N) xor H(g), H(I), s, A, B, K)
    const hxor = H(this.hashAlg, this.N, this.N) ^ H(this.hashAlg, this.N, this.g);
    const buf =
      numToHex(hxor) +
      shaStr(username, this.hashAlg) +
      xsalt +
      this.A +
      xbb +
      this.K;
    const bytes = hexToBytes(buf);
    this.M = createHash(this.hashAlg).update(bytes).digest("hex");

    // H_AMK = H(A, M, K)
    const amkBytes = hexToBytes(this.A + this.M + this.K);
    this.H_AMK = numToHex(
      BigInt("0x" + createHash(this.hashAlg).update(amkBytes).digest("hex"))
    );

    return this.M;
  }

  private calcX(username: string, password: string, xsalt: string): bigint {
    const spad = xsalt.length % 2 !== 0 ? "0" : "";
    const inner = shaStr(`${username}:${password}`, this.hashAlg);
    return BigInt("0x" + shaHex(spad + xsalt + inner, this.hashAlg));
  }

  private calcXHex(xpassword: string, xsalt: string): bigint {
    // calc_x_hex: sha_hex(xsalt + sha_hex(":" hex + xpassword), hash)
    const colonHex = ":".charCodeAt(0).toString(16);
    const inner = shaHex(colonHex + xpassword, this.hashAlg);
    return BigInt("0x" + shaHex(xsalt + inner, this.hashAlg));
  }
}

// ── Apple PBKDF2 password derivation ───────────────────────────────────────

export function applePbkdf2(
  password: string,
  salt: Buffer,
  iterations: number,
  keyLength: number,
  protocol: string
): Buffer {
  if (!["s2k", "s2k_fo"].includes(protocol)) {
    throw new Error(`Unsupported protocol '${protocol}' for pbkdf2`);
  }

  // First hash the password with SHA-256
  let passwordBytes: Buffer | string = createHash("sha256").update(password).digest();

  if (protocol === "s2k_fo") {
    // Legacy: convert to hex string
    passwordBytes = passwordBytes.toString("hex");
  }

  return pbkdf2Sync(passwordBytes, salt, iterations, keyLength, "sha256");
}
