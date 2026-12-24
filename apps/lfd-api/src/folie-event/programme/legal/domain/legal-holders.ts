import type { FolieEventLegalKind } from "@lfd/backoffice-contracts";

import type { LegalTextRef } from "../../../../legal-texts/channels/readings/index.js";

/** Des valeurs écrites en base. */
const APPLICATION = "folie_event";
const SITE = "site";

export const LEGAL_LABELS: Readonly<Record<FolieEventLegalKind, string>> = {
  sales_terms: "Conditions générales de vente",
  terms_of_use: "Conditions générales d'utilisation",
  privacy: "Politique de confidentialité",
  legal_notice: "Mentions légales",
};

/** Les CGV sont à la société qui vend ; les autres textes, à tout le site. */
export type SiteKind = Exclude<FolieEventLegalKind, "sales_terms">;
export const SITE_KINDS: readonly SiteKind[] = ["terms_of_use", "privacy", "legal_notice"];

export const LEGAL_APPLICATION = APPLICATION;
export const SITE_HOLDER = SITE;

export function salesTermsOf(legalEntityId: string): LegalTextRef {
  return { application: APPLICATION, holder: legalEntityId, kind: "sales_terms" };
}

export function siteText(kind: SiteKind): LegalTextRef {
  return { application: APPLICATION, holder: SITE, kind };
}
