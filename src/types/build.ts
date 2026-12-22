import type { BuildProcessingState } from "./enums.js";

export interface Build {
  id: string;
  type: "builds";
  attributes: {
    version: string;
    uploadedDate: string;
    expirationDate: string;
    expired: boolean;
    minOsVersion: string | null;
    iconAssetToken: unknown | null;
    processingState: BuildProcessingState;
    buildAudienceType: string | null;
    usesNonExemptEncryption: boolean | null;
    computedMinMacOsVersion: string | null;
  };
  relationships?: {
    app?: { data: { type: "apps"; id: string } };
    preReleaseVersion?: {
      data: { type: "preReleaseVersions"; id: string } | null;
    };
    buildBetaDetail?: {
      data: { type: "buildBetaDetails"; id: string } | null;
    };
    betaGroups?: {
      data: Array<{ type: "betaGroups"; id: string }>;
    };
  };
}

export interface BetaGroup {
  id: string;
  type: "betaGroups";
  attributes: {
    name: string;
    isInternalGroup: boolean;
    publicLinkEnabled: boolean;
    publicLinkId: string | null;
    publicLinkLimit: number | null;
    publicLink: string | null;
    feedbackEnabled: boolean;
    hasAccessToAllBuilds: boolean;
    iosBuildsAvailableForAppleSiliconMac: boolean;
  };
  relationships?: {
    app?: { data: { type: "apps"; id: string } };
    builds?: { data: Array<{ type: "builds"; id: string }> };
    betaTesters?: { data: Array<{ type: "betaTesters"; id: string }> };
  };
}

export interface BetaBuildLocalization {
  id: string;
  type: "betaBuildLocalizations";
  attributes: {
    whatsNew: string | null;
    locale: string;
  };
}

export interface BuildBetaDetail {
  id: string;
  type: "buildBetaDetails";
  attributes: {
    autoNotifyEnabled: boolean;
    internalBuildState: string;
    externalBuildState: string;
  };
}

export interface PreReleaseVersion {
  id: string;
  type: "preReleaseVersions";
  attributes: {
    version: string;
    platform: string;
  };
}
