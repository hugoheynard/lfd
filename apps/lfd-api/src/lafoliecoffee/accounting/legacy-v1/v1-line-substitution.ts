/**
 * **La ligne v1 venue d'un complément de remplacement**, copie figée de ce
 * que les pièces v1 ont écrit (`plan-bloc-invoicing.md`, § 3.5, point 4) :
 * le numéro du complément et la phrase qui nomme ce qu'il remplace. Propre à
 * la v1 ; le corps v2 porte la mention et la note composées par
 * l'application. Ne grandit plus, disparaît avec le traducteur (B8).
 */
export interface InvoiceLineSubstitution {
  /** Le numéro du complément (CMD-…). */
  readonly supplementReference: string;
  /** « Remplacement de 10 × Croissant (CMD-1042) », ou « Complément de CMD-1042 ». */
  readonly phrase: string;
}
