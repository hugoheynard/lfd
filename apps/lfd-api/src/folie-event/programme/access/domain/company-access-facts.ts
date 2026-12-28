import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Les faits de l'accès aux sociétés. Des valeurs écrites : elles gardent leur nom. */
export const COMPANY_ACCESS_FACTS = {
  granted: "folie_event_company_access.granted",
  revoked: "folie_event_company_access.revoked",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/** Le sujet est la PERSONNE : son identifiant est celui de sa fiche. */
export const COMPANY_ACCESS_SUBJECT = "folie_event_company_access";
