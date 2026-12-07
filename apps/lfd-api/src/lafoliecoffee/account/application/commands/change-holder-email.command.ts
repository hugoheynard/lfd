import type { ContactDetailsInput } from "../../domain/value-objects/contact-details.js";

/**
 * **Changer l'adresse du détenteur** — c'est-à-dire confier la détention au
 * compte de la nouvelle adresse (plan
 * `documentation/comptes-client/plan-changer-l-adresse-du-detenteur.md`, § 3.2).
 *
 * L'adresse du détenteur sur la fiche EST son adresse de connexion : on ne
 * renomme jamais le compte d'un autre, on transfère. Le geste reçoit donc le
 * contact complet du nouveau détenteur, et pas l'adresse seule : ce peut être
 * une autre personne, dont le nom et le téléphone ne sont pas ceux de
 * l'ancien. L'écran le pré-remplit avec la fiche quand c'est la même personne
 * qui change de boîte.
 *
 * `expectedRevision` : la révision de la fiche lue par l'écran (`If-Match`),
 * ou `null`. `intentKey` : la clé d'intention du dialogue (`Idempotency-Key`).
 * `actorStaffId` : l'id de la fiche du staff — une trace, pas une autorisation.
 */
export class ChangeHolderEmailCommand {
  constructor(
    readonly companyId: string,
    readonly holder: ContactDetailsInput,
    readonly expectedRevision: number | null,
    readonly intentKey: string,
    readonly actorStaffId: string,
  ) {}
}
