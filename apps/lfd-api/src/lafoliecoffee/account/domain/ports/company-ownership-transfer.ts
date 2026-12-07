/**
 * Ce qu'un transfert de détention a réellement fait.
 *
 * `already_done` : la cible détenait déjà la société et l'ancien ne la détenait
 * plus — un geste identique est passé avant celui-ci. Rien n'est réécrit.
 */
export type OwnershipTransferOutcome = "done" | "already_done";

/**
 * **Transférer la détention** d'une société d'un compte à un autre.
 *
 * Une écriture nommée et conditionnée, pas un `load`/`save` : l'invariant
 * « un seul détenteur par société » est tenu par l'index `memberships_one_owner`,
 * et c'est la condition de chaque `UPDATE` qui ferme la course entre deux
 * transferts. Un agrégat chargé puis réécrit perdrait cette atomicité sans
 * porter une règle de plus.
 *
 * Distinct de `CompanyMemberRepository` (ISP) : un seul geste transfère, et les
 * autres n'ont pas à le savoir possible. À appeler dans une unité de travail.
 */
export abstract class CompanyOwnershipTransfer {
  /**
   * L'ancien détenteur devient gestionnaire (`admin`), la cible devient
   * détentrice, et la carte du carnet de l'ancien, s'il en a une en `owner`,
   * suit son rattachement. Le mur `company_id` est dans chaque `WHERE`.
   *
   * @throws {HolderTransferRaceLostError} `fromUserId` ne détient plus la
   *   société, ou la cible n'y est plus rattachée.
   */
  abstract transferOwnership(
    companyId: string,
    fromUserId: string,
    toUserId: string,
  ): Promise<OwnershipTransferOutcome>;
}
