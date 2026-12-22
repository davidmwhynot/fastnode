import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";

export interface LocalizedMetadata {
  locale: string;
  description?: string;
  keywords?: string;
  releaseNotes?: string;
  supportUrl?: string;
  marketingUrl?: string;
  promotionalText?: string;
  name?: string;
  subtitle?: string;
  privacyUrl?: string;
}

/**
 * Review information submitted to App Store Connect for App Review.
 * Mirrors Fastlane deliver's `review_first_name`, `review_last_name`,
 * etc. (upload_metadata.rb lines 45-51), mapping to ASC's
 * `appStoreReviewDetails` attribute names.
 */
export interface ReviewInformation {
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  emailAddress?: string;
  demoUser?: string;
  demoPassword?: string;
  notes?: string;
}

export interface MetadataSet {
  localizations: LocalizedMetadata[];
  copyright?: string;
  /** Typed review information extracted from `review_information/`. */
  reviewInformation?: ReviewInformation;
  /** Raw review information map, including any unrecognised filenames. */
  reviewInfo?: Record<string, string>;
}

/**
 * Map from a `metadata/review_information/` filename (without `.txt`) to
 * its `ReviewInformation` field. Supports both the modern ASC-aligned
 * names and Fastlane's legacy `review_*` names.
 */
const REVIEW_FILENAME_TO_FIELD: Record<string, keyof ReviewInformation> = {
  // Modern (ASC-aligned) filenames
  first_name: "firstName",
  last_name: "lastName",
  phone_number: "phoneNumber",
  email_address: "emailAddress",
  demo_user: "demoUser",
  demo_password: "demoPassword",
  notes: "notes",
  // Legacy Fastlane filenames
  review_first_name: "firstName",
  review_last_name: "lastName",
  review_phone_number: "phoneNumber",
  review_email: "emailAddress",
  review_demo_user: "demoUser",
  review_demo_password: "demoPassword",
  review_notes: "notes",
};

const LOCALE_FILES: Record<string, string> = {
  "description.txt": "description",
  "keywords.txt": "keywords",
  "release_notes.txt": "releaseNotes",
  "support_url.txt": "supportUrl",
  "marketing_url.txt": "marketingUrl",
  "promotional_text.txt": "promotionalText",
  "name.txt": "name",
  "subtitle.txt": "subtitle",
  "privacy_url.txt": "privacyUrl",
};

export async function loadMetadata(metadataPath: string): Promise<MetadataSet> {
  const localizations: LocalizedMetadata[] = [];
  let copyright: string | undefined;
  let reviewInfo: Record<string, string> | undefined;
  let reviewInformation: ReviewInformation | undefined;

  // Read copyright
  try {
    copyright = (await readFile(join(metadataPath, "copyright.txt"), "utf-8")).trim();
  } catch {
    // Optional
  }

  // Read review info
  const reviewDir = join(metadataPath, "review_information");
  try {
    const reviewStat = await stat(reviewDir);
    if (reviewStat.isDirectory()) {
      reviewInfo = {};
      reviewInformation = {};
      const files = await readdir(reviewDir);
      for (const file of files) {
        if (!file.endsWith(".txt")) continue;
        const key = file.replace(".txt", "");
        const content = (await readFile(join(reviewDir, file), "utf-8")).trim();
        reviewInfo[key] = content;
        const field = REVIEW_FILENAME_TO_FIELD[key];
        if (field && content) reviewInformation[field] = content;
      }
    }
  } catch {
    // Optional
  }

  // Read locale directories
  const entries = await readdir(metadataPath, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === "review_information" || entry.name === "trade_representative_contact_information") continue;

    const locale = entry.name;
    const localeDir = join(metadataPath, locale);
    const localization: LocalizedMetadata = { locale };

    for (const [filename, key] of Object.entries(LOCALE_FILES)) {
      try {
        const content = (await readFile(join(localeDir, filename), "utf-8")).trim();
        if (content) {
          (localization as any)[key] = content;
        }
      } catch {
        // File doesn't exist — optional
      }
    }

    localizations.push(localization);
  }

  return { localizations, copyright, reviewInfo, reviewInformation };
}
