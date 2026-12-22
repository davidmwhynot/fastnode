import { Command } from "commander";

export function createCertCommand(): Command {
  return new Command("cert")
    .description("Create or fetch code signing certificates")
    .option("--development", "Create a development certificate")
    .option("--force", "Force create a new certificate")
    .option("--type <type>", "Certificate type")
    .option("--platform <platform>", "Platform (ios, macos)", "ios")
    .option("--output-path <path>", "Output directory for certificate files")
    .option("--keychain-path <path>", "Keychain to import certificate into")
    .action(async (opts) => {
      const { resolveClientFromEnv } = await import("../options.js");
      const { createCertificate } = await import("../../cert/cert.js");

      const client = await resolveClientFromEnv();
      const result = await createCertificate({
        client,
        development: opts.development,
        force: opts.force,
        type: opts.type,
        platform: opts.platform,
        outputDir: opts.outputPath,
        keychainPath: opts.keychainPath,
      });

      console.log(`Certificate: ${result.certificate.attributes.name}`);
      console.log(`  ID: ${result.certificate.id}`);
      console.log(`  Type: ${result.certificate.attributes.certificateType}`);
      console.log(`  Expires: ${result.certificate.attributes.expirationDate}`);
      if (result.certPath) console.log(`  Saved to: ${result.certPath}`);
    });
}
