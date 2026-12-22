import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as plist from "plist";

const execFileAsync = promisify(execFile);

export interface ProvisioningProfileInfo {
  uuid: string;
  name: string;
  appIdName: string;
  teamIdentifier: string[];
  teamName: string;
  creationDate: Date;
  expirationDate: Date;
  certificates: Buffer[];
  provisionedDevices: string[];
  entitlements: Record<string, unknown>;
}

export async function parseProvisioningProfile(
  data: Buffer
): Promise<ProvisioningProfileInfo> {
  // Write to temp file
  const tempPath = join(tmpdir(), `fastnode-profile-${Date.now()}.mobileprovision`);
  await writeFile(tempPath, data);

  try {
    // Extract the plist from the CMS/PKCS#7 envelope
    const { stdout } = await execFileAsync("security", ["cms", "-D", "-i", tempPath]);

    const parsed = plist.parse(stdout) as Record<string, any>;

    return {
      uuid: parsed.UUID ?? "",
      name: parsed.Name ?? "",
      appIdName: parsed.AppIDName ?? "",
      teamIdentifier: parsed.TeamIdentifier ?? [],
      teamName: parsed.TeamName ?? "",
      creationDate: new Date(parsed.CreationDate ?? 0),
      expirationDate: new Date(parsed.ExpirationDate ?? 0),
      certificates: (parsed.DeveloperCertificates ?? []).map((c: any) =>
        Buffer.from(c, "base64")
      ),
      provisionedDevices: parsed.ProvisionedDevices ?? [],
      entitlements: parsed.Entitlements ?? {},
    };
  } finally {
    await unlink(tempPath).catch(() => {});
  }
}
