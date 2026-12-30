/**
 * Ce qui retient la date de signature d'un mandat :
 *
 * - `open_batch` / `open_export` : un fichier en préparation, encore annulable ;
 * - `sent` : la banque la connaît, ou on ne peut pas prouver le contraire.
 */
export type MandateDateHolder = "open_batch" | "open_export" | "sent";

/**
 * Port de lecture : **la banque connaît-elle déjà ce mandat ?** La
 * comptabilité seule le sait — lots, exports et essais sont à elle — ; `payments`
 * le demande avant de corriger une date de signature.
 *
 * Plus strict que `BatchedMandatesReader`, qui ne compte que les lots vivants :
 * un lot rejeté ou un export abandonné a pu partir. **Un fichier téléchargé est
 * réputé envoyé.**
 */
export abstract class MandateDateHolderReader {
  /** `null` : rien ne la retient, la date se corrige. */
  abstract holderOf(mandateId: string): Promise<MandateDateHolder | null>;
}
