import type { CollectionBatchLine } from "../entities/collection-batch-line.js";
import type { MandateNow } from "../ports/mandate-recheck.reader.js";

/**
 * **La relecture du dépôt** : ce qui a changé depuis la constitution, en
 * phrases qui nomment — le verdict que `CollectionBatch.markDeposited` reçoit.
 *
 * Un mandat absent de `mandates` n'existe plus et compte comme révoqué ; un
 * mandat encore actif dont le compte n'a plus l'IBAN figé sur la ligne
 * refuse aussi : le fichier débiterait l'ancien compte. De même une date de
 * signature corrigée depuis : le fichier porterait l'ancienne.
 */
export function depositRecheckProblems(
  lines: readonly CollectionBatchLine[],
  mandates: ReadonlyMap<string, MandateNow>,
  cancelledOrderNumbers: readonly string[],
): readonly string[] {
  const mandateProblems = lines.flatMap((line) => {
    const current = mandates.get(line.mandateId);
    if (current?.active !== true) {
      return [`le mandat ${line.mandateReference.value} de ${line.debtorName} n'est plus actif`];
    }
    if (current.iban !== line.debtorIban.value) {
      return [`le compte de ${line.debtorName} a changé depuis la constitution`];
    }
    return current.signedAt?.getTime() === line.mandateSignedAt.getTime()
      ? []
      : [`la date de signature du mandat de ${line.debtorName} a changé depuis la constitution`];
  });
  return [
    ...mandateProblems,
    ...cancelledOrderNumbers.map((orderNumber) => `la commande ${orderNumber} a été annulée`),
  ];
}
