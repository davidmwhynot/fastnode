/**
 * Apple Pay Payment Processing Certificate generation.
 *
 * The one manual Apple-portal step in wiring up in-app Apple Pay with a PSP
 * (e.g. Stripe): the PSP hands you a CSR, which must be uploaded to the
 * Merchant ID in Apple Developer to mint a Payment Processing Certificate, then
 * the resulting `.cer` downloaded and given back to the PSP so it can decrypt
 * payment tokens. This automates the Apple side end to end from the CSR.
 *
 * Merchant certs are created through the legacy session-cookie portal API
 * (same as the merchant IDs themselves). Endpoint shapes are pinned in
 * PortalClient (createApplePayCertificate / downloadApplePayCertificate),
 * ported 1:1 from Spaceship.
 */
import type { AppleSession } from "../client/apple-session.js";
import { PortalClient } from "../client/portal.js";

export interface ApplePayCertInput {
  session: AppleSession;
  /** The team the merchant ID lives on (the credential's team). */
  teamId: string;
  /** The merchant identifier (`merchant.…`) to mint the certificate on. */
  merchantIdentifier: string;
  /** PEM CSR string — the "Apple Pay CSR" the PSP (Stripe) gives you. */
  csr: string;
  onLog?: (m: string) => void;
}

export interface ApplePayCertResult {
  merchantIdentifier: string;
  /** Apple's internal merchant id the cert was minted on. */
  omcId: string;
  /** Apple's certificate id (for later download / revoke). */
  certificateId: string;
  /** The DER `.cer` bytes, base64-encoded — upload this back to the PSP. */
  certificateBase64: string;
}

/**
 * Upload a CSR to a Merchant ID and return the minted Apple Pay Payment
 * Processing Certificate. Idempotent-ish: Apple allows a small number of live
 * certs per merchant; if you re-run with a new CSR it mints another.
 *
 * Throws a clear error if the merchant identifier doesn't exist on the team
 * (the caller should add the Apple Pay capability first, which registers it).
 */
export async function generateApplePayCertificate(
  input: ApplePayCertInput,
): Promise<ApplePayCertResult> {
  const log = input.onLog ?? (() => {});
  const csr = input.csr?.trim();
  if (!csr || !/BEGIN CERTIFICATE REQUEST/.test(csr)) {
    throw new Error(
      "The CSR doesn't look like a PEM certificate request. Paste the full " +
        "contents of the .certSigningRequest file your PSP (e.g. Stripe) gave " +
        "you, including the -----BEGIN CERTIFICATE REQUEST----- lines.",
    );
  }

  const portal = new PortalClient(input.session, input.teamId);
  await portal.init();

  log(`Finding merchant ${input.merchantIdentifier} on team ${input.teamId}…`);
  const merchants = await portal.listMerchants();
  const hit = merchants.find((m: { identifier?: string }) => m.identifier === input.merchantIdentifier);
  if (!hit?.omcId) {
    const have = merchants
      .map((m: { identifier?: string }) => m.identifier)
      .filter(Boolean)
      .join(", ") || "none";
    throw new Error(
      `Merchant "${input.merchantIdentifier}" doesn't exist on team ${input.teamId} ` +
        `(team has: ${have}). Add the Apple Pay capability to this app first — ` +
        `that registers the merchant ID — then generate the certificate.`,
    );
  }
  const omcId = String(hit.omcId);

  log(`Uploading CSR to ${input.merchantIdentifier} (${omcId})…`);
  const cert = await portal.createApplePayCertificate({ omcId, csrContent: csr });
  const certificateId: string | undefined = cert?.certificateId ?? cert?.certRequestId;
  if (!certificateId) {
    throw new Error("Apple accepted the CSR but returned no certificate id.");
  }

  // Prefer inline content when the submit response carries it; otherwise
  // download it explicitly (same pattern as the push / distribution certs).
  let der: Buffer;
  if (cert.certificateContent) {
    der = Buffer.from(cert.certificateContent, "base64");
  } else {
    log(`Downloading certificate ${certificateId}…`);
    der = await portal.downloadApplePayCertificate(certificateId);
  }

  log(`Apple Pay Payment Processing Certificate ${certificateId} ready.`);
  return {
    merchantIdentifier: input.merchantIdentifier,
    omcId,
    certificateId,
    certificateBase64: der.toString("base64"),
  };
}
