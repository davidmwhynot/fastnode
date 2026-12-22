import type { CertificateType, Platform } from "./enums.js";

export interface Certificate {
  id: string;
  type: "certificates";
  attributes: {
    certificateContent: string;
    displayName: string;
    expirationDate: string;
    name: string;
    platform: Platform | null;
    serialNumber: string;
    certificateType: CertificateType;
    requesterEmail: string | null;
    requesterFirstName: string | null;
    requesterLastName: string | null;
  };
}
