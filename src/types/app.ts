import type { ContentRightsDeclaration } from "./enums.js";

export interface App {
  id: string;
  type: "apps";
  attributes: {
    name: string;
    bundleId: string;
    sku: string;
    primaryLocale: string;
    removed: boolean;
    isAAG: boolean;
    availableInNewTerritories: boolean;
    contentRightsDeclaration: ContentRightsDeclaration | null;
  };
  relationships?: {
    appStoreVersions?: {
      data: Array<{ type: "appStoreVersions"; id: string }>;
    };
    betaGroups?: {
      data: Array<{ type: "betaGroups"; id: string }>;
    };
  };
}
