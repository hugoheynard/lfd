import type { SeparateInvoiceChoice } from "../entities/separate-invoice-choice.js";

/**
 * Port d'**écriture** de « Ce client peut demander une facture à part » : il
 * prend et rend l'agrégat {@link SeparateInvoiceChoice}. L'écran le lit par
 * `SeparateInvoiceChoiceReader`, la passation par `SeparateInvoiceChoicePolicy`.
 */
export abstract class SeparateInvoiceChoiceRepository {
  /** La société, son réglage et son payeur à `at` ; `null` : société inconnue. */
  abstract load(companyId: string, at: Date): Promise<SeparateInvoiceChoice | null>;

  /** Écrit le geste avec sa trace ; rien si l'agrégat n'a rien changé. */
  abstract save(choice: SeparateInvoiceChoice): Promise<void>;
}
