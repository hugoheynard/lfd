/** Des valeurs écrites en base : elles gardent leur nom. */
export const LEGAL_TEXT_KINDS = ["sales_terms", "terms_of_use", "privacy", "legal_notice"] as const;
export type LegalTextKind = (typeof LEGAL_TEXT_KINDS)[number];

/** Quel texte : sa nature, dans l'application qui le tient, pour qui elle l'a rangé. */
export interface LegalTextRef {
  readonly application: string;
  /** Opaque : une société, ou tout un site. L'application seule sait le lire. */
  readonly holder: string;
  readonly kind: LegalTextKind;
}
