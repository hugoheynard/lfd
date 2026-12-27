import type { CompanyMemberRecord } from "./company-member.repository.js";

/** Une personne du compte principal, avec la place qu'elle a dans le site. */
export interface SiteHeirRecord extends CompanyMemberRecord {
  /** Le principal dont elle hérite. */
  readonly via: { readonly companyId: string; readonly name: string };
}

/**
 * **Qui a sa place dans un site par son compte principal** — les personnes que
 * la passation accepte au nom du site sans qu'elles y soient rattachées
 * (`documentation/comptes-client/entrer-dans-ses-sites.md`). Vide pour une
 * société sans principal.
 *
 * À part de `CompanyMemberReader`, qui liste les rattachements : inviter ou
 * renvoyer un accès ne regarde que ceux-là.
 */
export abstract class SiteHeirsReader {
  abstract heirsOf(companyId: string): Promise<readonly SiteHeirRecord[]>;
}
