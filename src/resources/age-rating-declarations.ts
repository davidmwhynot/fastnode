import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse } from "../client/types.js";

export interface AgeRatingDeclarationAttributes {
  alcoholTobaccoOrDrugUseOrReferences?: string | null;
  contests?: string | null;
  gamblingSimulated?: string | null;
  medicalOrTreatmentInformation?: string | null;
  profanityOrCrudeHumor?: string | null;
  sexualContentGraphicAndNudity?: string | null;
  sexualContentOrNudity?: string | null;
  horrorOrFearThemes?: string | null;
  matureOrSuggestiveThemes?: string | null;
  unrestrictedWebAccess?: boolean | null;
  gamblingAndContests?: boolean | null;
  gambling?: string | null;
  violenceCartoonOrFantasy?: string | null;
  violenceRealistic?: string | null;
  violenceRealisticProlongedGraphicOrSadistic?: string | null;
  kidsAgeBand?: string | null;
  seventeenPlus?: boolean | null;
}

export type AgeRatingDeclaration = JsonApiResource<
  "ageRatingDeclarations",
  AgeRatingDeclarationAttributes
>;

export class AgeRatingDeclarationsResource {
  constructor(private http: RequestClient) {}

  async get(id: string): Promise<AgeRatingDeclaration> {
    const response = await this.http.get<JsonApiResponse<AgeRatingDeclaration>>(
      `/v1/ageRatingDeclarations/${id}`
    );
    return response.data;
  }

  async update(
    id: string,
    attributes: Partial<AgeRatingDeclarationAttributes>
  ): Promise<AgeRatingDeclaration> {
    const response = await this.http.patch<
      JsonApiResponse<AgeRatingDeclaration>
    >(`/v1/ageRatingDeclarations/${id}`, {
      data: { type: "ageRatingDeclarations", id, attributes },
    });
    return response.data;
  }
}
