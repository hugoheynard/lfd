import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/** En procédure simplifiée, un fichier ne sort pas avant d'être marqué envoyé. */
export class BatchFileNotSentError extends BusinessError {
  constructor(
    readonly batchId: string,
    readonly status: "constituted" | "cancelled",
  ) {
    super(
      "accounting.collection.batch_file_not_sent",
      status === "constituted"
        ? "En procédure simplifiée, le fichier se télécharge en le marquant envoyé. Ouvrir la procédure et cliquer sur « Télécharger et marquer envoyé »."
        : "Ce fichier a été annulé sans être envoyé : il ne se télécharge plus. Ouvrir la dernière clôture, dont le fichier reprend ses factures.",
    );
  }
}
