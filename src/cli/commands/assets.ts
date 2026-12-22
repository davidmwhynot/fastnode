import { Command } from "commander";
import type { AppAssetLibraryFeature, AppAssetLibraryPlacementType } from "../../types/enums.js";

export function createAssetsCommand(): Command {
  const assets = new Command("assets").description(
    "App Store asset library — screenshots, previews, product page headers, search results assets"
  );

  assets
    .command("specs")
    .description("List placement groups and the image sizes Apple accepts for each (from ASC reference data)")
    .option("--feature <feature>", "APP_STORE_VERSIONS, CUSTOM_PRODUCT_PAGES, IN_APP_EVENTS, …", "APP_STORE_VERSIONS")
    .option("--placement-type <type>", "e.g. APP_SCREENSHOT, PRODUCT_PAGE_HEADER_ASSET")
    .option("--json", "Print the raw reference data")
    .action(async (opts) => {
      const { resolveClientFromEnv } = await import("../options.js");
      const client = await resolveClientFromEnv();
      const feature = opts.feature as AppAssetLibraryFeature;
      const refData = await client.appAssetLibraries.refData({
        features: [feature],
        placementTypes: opts.placementType ? [opts.placementType as AppAssetLibraryPlacementType] : undefined,
      });
      if (opts.json) {
        console.log(JSON.stringify(refData, null, 2));
        return;
      }
      const policies = refData.features?.find((f) => f.featureId === feature)?.placementPolicies ?? [];
      const specs = new Map([...(refData.imageSpecs ?? []), ...(refData.videoSpecs ?? [])].map((s) => [s.specId, s]));
      for (const type of refData.placementTypes ?? []) {
        if (opts.placementType && type.placementTypeId !== opts.placementType) continue;
        const policy = policies.find((p) => p.placementType === type.placementTypeId);
        if (policies.length && !policy) continue;
        console.log(`\n${type.placementTypeId}  (${(type.acceptsAssetCategories ?? []).join(", ")})`);
        for (const mapping of type.specMappings ?? []) {
          const max = policy?.groupLimits?.find((l) => l.groupIds.includes(mapping.placementGroupId))?.maxCount;
          const sizes = mapping.specs
            .map((id) => specs.get(id))
            .filter((s): s is NonNullable<typeof s> => Boolean(s))
            .map((s) => {
              const d = s.dimensions;
              const w = d.minWidth === d.maxWidth ? `${d.minWidth}` : `${d.minWidth}-${d.maxWidth}`;
              const h = d.minHeight === d.maxHeight ? `${d.minHeight}` : `${d.minHeight}-${d.maxHeight}`;
              return `${w}×${h}`;
            });
          console.log(`  ${mapping.placementGroupId.padEnd(44)} ${max ? `max ${max}  ` : ""}${sizes.join(", ")}`);
        }
      }
    });

  assets
    .command("list")
    .description("List images and videos in an app's asset library")
    .requiredOption("-a, --app-identifier <id>", "Bundle identifier")
    .action(async (opts) => {
      const { resolveClientFromEnv } = await import("../options.js");
      const client = await resolveClientFromEnv();
      const app = await client.apps.findByBundleId(opts.appIdentifier);
      if (!app) throw new Error(`App not found: ${opts.appIdentifier}`);
      const library = await client.appAssetLibraries.getForApp(app.id);
      const [images, videos] = await Promise.all([
        client.appAssetLibraries.listImages(library.id),
        client.appAssetLibraries.listVideos(library.id),
      ]);
      for (const a of [...images, ...videos]) {
        const at = a.attributes;
        console.log(`${a.type === "appAssetLibraryImages" ? "image" : "video"}  ${a.id}  ${String(at.state).padEnd(22)} ${at.category}  ${at.referenceName ?? at.fileName}`);
      }
      if (!images.length && !videos.length) console.log("Asset library is empty");
    });

  return assets;
}
