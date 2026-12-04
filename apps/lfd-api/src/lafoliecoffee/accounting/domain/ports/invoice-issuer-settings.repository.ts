import type { InvoiceIssuerSettings } from "../entities/invoice-issuer-settings.js";

/**
 * Port d'**écriture** de la facturation d'une entité (`invoice_issuer`).
 *
 * `load` → méthode métier → `save`, sous le verrou de version de la ligne :
 * le gel du préfixe vit dans l'agrégat, pas dans une écriture ciblée.
 */
export abstract class InvoiceIssuerSettingsRepository {
  /**
   * La facturation de l'entité, ou `null` si sa ligne manque. Relit aussi
   * l'existence d'une pièce de l'entité : c'est ce qui gèle le préfixe.
   */
  abstract load(legalEntityId: string): Promise<InvoiceIssuerSettings | null>;

  /**
   * Écrit l'agrégat entier ; une ligne absente est créée.
   *
   * @throws {LegalEntityChangedConcurrentlyError} la ligne a changé depuis la lecture.
   */
  abstract save(issuer: InvoiceIssuerSettings): Promise<void>;

  /**
   * L'identifiant de l'**autre** entité qui porte déjà ce préfixe, ou `null`.
   * L'unicité est une propriété de l'ensemble, qu'un agrégat ne voit pas ; la
   * base la tient aussi (index unique), cette question sert à refuser avec un
   * nom.
   */
  abstract prefixHolder(prefix: string, exceptLegalEntityId: string): Promise<string | null>;
}
