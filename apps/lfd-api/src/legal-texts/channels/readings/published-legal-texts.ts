import type { LegalContent } from "../../text/domain/legal-content.js";
import type { LegalTextRef } from "../legal-text-ref.js";

/** Une version publiée, sans son texte : de quoi la citer. */
export interface LegalVersionMark {
  readonly versionId: string;
  readonly number: number;
  readonly publishedAt: Date;
}

export interface LegalVersion extends LegalVersionMark {
  readonly ref: LegalTextRef;
  readonly content: LegalContent;
  /** Une version plus récente l'a remplacée. */
  readonly superseded: boolean;
}

/**
 * **Les versions publiées**, que tout le monde peut lire. Une version se relit telle
 * qu'elle a été acceptée, même remplacée depuis.
 */
export abstract class PublishedLegalTexts {
  /** Celle qu'on accepte aujourd'hui ; `null` : ce texte n'a jamais été publié. */
  abstract inForce(ref: LegalTextRef): Promise<LegalVersionMark | null>;

  abstract version(versionId: string): Promise<LegalVersion | null>;
}
