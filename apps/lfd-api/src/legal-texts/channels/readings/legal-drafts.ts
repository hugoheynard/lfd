import type { LegalContent } from "../../text/domain/legal-content.js";
import type { LegalTextRef } from "../legal-text-ref.js";
import type { LegalVersionMark } from "./published-legal-texts.js";

/** Un texte tel que qui l'écrit le voit. */
export interface LegalDraft {
  readonly ref: LegalTextRef;
  /** `null` : jamais écrit. */
  readonly draft: LegalContent | null;
  /** 0 : jamais enregistré. */
  readonly version: number;
  readonly published: (LegalVersionMark & { readonly publishedByStaffId: string }) | null;
  /** Le brouillon dit autre chose que ce qui est en ligne. */
  readonly unpublishedChanges: boolean;
}

/**
 * **Les brouillons d'une application.** 🔴 SANS mur : l'appelant ne demande que des
 * détenteurs qu'il a le droit de lire.
 */
export abstract class LegalDrafts {
  /** Un texte jamais écrit est absent. */
  abstract of(application: string, holders: readonly string[]): Promise<readonly LegalDraft[]>;
}
