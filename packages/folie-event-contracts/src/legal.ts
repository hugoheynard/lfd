import type { FolieEventPublicText } from "./public-event.js";

/** **Un texte légal du site des billets**, dans une version publiée (`legal/les-textes-legaux.md`). */
export interface FolieEventLegalVersionView {
  readonly versionId: string;
  /** 1, 2, 3… */
  readonly number: number;
  /** ISO. */
  readonly publishedAt: string;
  /** La société qui vend, pour des CGV ; `null` : un texte de tout le site. */
  readonly sellerName: string | null;
  /** Une version plus récente l'a remplacée : on relit celle qu'on a acceptée. */
  readonly superseded: boolean;
  readonly title: FolieEventPublicText;
  readonly articles: readonly {
    readonly heading: FolieEventPublicText;
    readonly body: FolieEventPublicText;
  }[];
}
