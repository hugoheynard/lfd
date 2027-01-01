import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { parisLongDay } from "./collection-errors.js";

/**
 * Les refus de l'envoi en une fois (`plan-procedure-simplifiee.md`, § 2.4) :
 * télécharger vaut envoi. Le risque que chacun ferme est le double
 * prélèvement — un second fichier porte d'autres identifiants, et la banque ne
 * reconnaîtrait pas le doublon.
 */

/** La préparation prendrait une autre clôture que celle que l'écran montre. */
export class ClosureNotLatestError extends BusinessError {
  constructor(
    readonly expected: Date,
    readonly latest: Date,
  ) {
    super(
      "accounting.collection.closure_not_latest",
      `La clôture du ${parisLongDay(expected)} n'est pas la dernière : ses factures partent avec celle du ${parisLongDay(latest)}. Ouvrir cette clôture-là et préparer son fichier.`,
    );
  }
}

/** La préparation a dépassé son délai : la transaction est annulée, rien n'est écrit. */
export class ConstitutionInterruptedError extends BusinessError {
  constructor() {
    super(
      "accounting.collection.constitution_interrupted",
      "La préparation du lot a pris trop de temps et s'est arrêtée : rien n'a été enregistré, aucun avis n'est parti. Réessayer dans une minute ; si cela recommence, prévenir la technique.",
    );
  }
}

/** Aucun fichier prêt pour cette clôture : jamais préparé, ou déjà envoyé. */
export class NoBatchToSendError extends BusinessError {
  constructor(readonly closesAt: Date) {
    super(
      "accounting.collection.no_batch_to_send",
      `Aucun fichier n'attend d'être envoyé pour la clôture du ${parisLongDay(closesAt)} : il n'est pas préparé, ou il est déjà parti. Recharger la page pour voir où il en est.`,
    );
  }
}

/** L'échéance est atteinte : la banque refuserait le fichier, ou prélèverait un autre jour. */
export class CollectionDayReachedError extends BusinessError {
  constructor(
    readonly batchId: string,
    readonly scheme: string,
    readonly collectionDay: string | null,
  ) {
    const day =
      collectionDay === null
        ? "n'est pas connue"
        : `(${parisLongDay(new Date(`${collectionDay}T12:00:00.000Z`))}) est atteinte`;
    super(
      "accounting.collection.collection_day_reached",
      `La date de prélèvement du fichier ${scheme} ${day} : il ne part plus. Refaire le fichier, il prendra une nouvelle date.`,
    );
  }
}

/** Un lot pas déposé ne se déclare pas « jamais envoyé » : il se refait. */
export class NeverSentNotDepositedError extends BusinessError {
  constructor(
    readonly batchId: string,
    readonly status: string,
  ) {
    super(
      "accounting.collection.never_sent_not_deposited",
      status === "constituted"
        ? "Ce fichier n'est pas marqué envoyé : il n'y a rien à corriger. Le télécharger, ou le refaire."
        : "Ce fichier est déjà annulé ou rejeté : ses factures sont de nouveau à prélever.",
    );
  }
}

/** Un retour est enregistré : la banque a donc exécuté la remise. */
export class NeverSentHasReturnsError extends BusinessError {
  constructor(readonly debtorNames: readonly string[]) {
    super(
      "accounting.collection.never_sent_has_returns",
      `La banque a renvoyé des prélèvements de ce fichier (${debtorNames.join(", ")}) : il est donc parti. Traiter ces lignes dans les retours de la banque.`,
    );
  }
}

/** Quelqu'un a attesté avoir signé la remise : les deux ne peuvent pas être vrais. */
export class NeverSentButSignedError extends BusinessError {
  constructor(readonly batchId: string) {
    super(
      "accounting.collection.never_sent_but_signed",
      "La remise de ce fichier est attestée signée sur CENET : il est parti. Si c'est une erreur, retirer d'abord cette attestation, en disant pourquoi.",
    );
  }
}

/** Un fichier déjà téléchargé a pu partir : le refaire demande de l'avoir vérifié. */
export class RedoDownloadedBatchError extends BusinessError {
  constructor(readonly batchIds: readonly string[]) {
    super(
      "accounting.collection.redo_downloaded_batch",
      "Ce fichier a déjà été téléchargé : s'il est parti, le refaire prélèverait les clients deux fois. Vérifier sur CENET qu'aucune remise n'existe, le confirmer, puis recommencer.",
    );
  }
}
