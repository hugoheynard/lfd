/**
 * **Lecture seule** de l'adresse du COMPTE détenteur d'une société
 * (`users.email` du membre `owner`) — ce que « Modifier le détenteur » compare
 * à la saisie pour refuser un déplacement d'adresse.
 *
 * Distinct de `CompanyMemberRepository` (ISP) : corriger un nom ou un
 * téléphone n'a aucune raison de pouvoir rattacher ou rétrograder qui que ce
 * soit.
 */
export abstract class HolderAccountEmailReader {
  /** `null` sans rattachement `owner` (compte comptoir, détenteur pas encore rattaché). */
  abstract holderAccountEmailOf(companyId: string): Promise<string | null>;
}
