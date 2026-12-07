import type { Prisma } from "../../../platform/database/client/client.js";

/**
 * Le rattachement `owner` d'une société et l'adresse de SON COMPTE, à lire
 * dans la même requête que la société (`memberships: OWNER_ACCOUNT_EMAIL`).
 *
 * Un seul détenteur par société, tenu en base (`memberships_one_owner`) :
 * `take: 1` ne coupe rien, il dit qu'on attend une ligne au plus.
 */
export const OWNER_ACCOUNT_EMAIL = {
  where: { role: "owner" },
  orderBy: { createdAt: "asc" },
  select: { user: { select: { email: true } } },
  take: 1,
} as const satisfies Prisma.Company$membershipsArgs;

/** Ce qu'il faut d'une société pour dire l'adresse de son détenteur. */
export interface HolderEmailSource {
  readonly contactEmail: string;
  readonly memberships: readonly { readonly user: { readonly email: string } }[];
}

/**
 * L'adresse du détenteur : celle de son **compte** (`users.email` du membre
 * `owner`), pas le texte de la fiche — c'est par elle qu'il se connecte, et le
 * détenteur qui change d'adresse depuis son profil ne réécrit pas la fiche
 * (décidé par Hugo le 2026-12-07,
 * `documentation/comptes-client/plan-changer-l-adresse-du-detenteur.md`, Q4).
 *
 * Sans rattachement `owner` (une société qui n'a pas de détenteur), la fiche
 * reste la seule source : `companies.contact_email`, vide le plus souvent.
 */
export function holderEmailOf(company: HolderEmailSource): string {
  return company.memberships[0]?.user.email ?? company.contactEmail;
}
