import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du geste « Changer l'adresse du détenteur ». Chaque message nomme
 * le cas réel et le geste de sortie : il est lu par un commercial qui n'a pas
 * le code sous les yeux.
 */

/**
 * La fiche porte un détenteur, mais aucun compte ne détient la société.
 *
 * Transférer suppose un rattachement `owner` à rétrograder. Sans lui, il n'y a
 * rien à transférer : l'accès détenteur s'ouvre par le rattachement.
 */
export class CompanyHasNoHolderAccountError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.no_holder_account",
      "Aucun compte ne détient encore cette société : il n'y a pas de détention à transférer. " +
        "Ouvrir l'accès détenteur à la bonne adresse depuis la fiche, puis recommencer si besoin.",
    );
  }
}

/**
 * Le détenteur a changé pendant le geste : un autre transfert, ou un autre
 * rattachement, est passé entre la lecture et l'écriture.
 *
 * Rien n'est écrit (la transaction est annulée) ; la nouvelle adresse reste
 * gestionnaire, et le geste se rejoue après avoir relu la fiche.
 */
export class HolderTransferRaceLostError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.holder_transfer_race_lost",
      "Le détenteur de cette société a changé pendant l'opération : rien n'a été transféré. " +
        "Recharger la fiche pour voir le détenteur actuel, puis refaire « Changer l'adresse du détenteur » si besoin.",
    );
  }
}
