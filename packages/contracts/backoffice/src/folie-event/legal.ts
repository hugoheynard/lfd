import type { FolieEventText, FolieEventTextInput } from "./programme.js";

/** **Les textes légaux de Folie Events** (`documentation/legal/les-textes-legaux.md`). */

/** Les CGV sont à une société ; les autres, à tout le site. */
export type FolieEventLegalKind = "sales_terms" | "terms_of_use" | "privacy" | "legal_notice";

export interface FolieEventLegalContentView {
  readonly title: FolieEventText;
  readonly articles: readonly {
    readonly heading: FolieEventText;
    readonly body: FolieEventText;
  }[];
}

export interface FolieEventLegalTextView {
  readonly kind: FolieEventLegalKind;
  /** La société qui vend ; `null` : un texte de tout le site. */
  readonly company: { readonly id: string; readonly name: string } | null;
  /** `null` : jamais écrit. */
  readonly draft: FolieEventLegalContentView | null;
  /** 0 : jamais enregistré. */
  readonly version: number;
  readonly published: {
    readonly versionId: string;
    readonly number: number;
    /** ISO. */
    readonly publishedAt: string;
    /** `null` : une fiche qui n'existe plus. */
    readonly publishedByName: string | null;
  } | null;
  /** Le brouillon dit autre chose que ce qui est en ligne. */
  readonly unpublishedChanges: boolean;
}

export interface FolieEventLegalTextsView {
  readonly texts: readonly FolieEventLegalTextView[];
  /** Un texte du site s'applique à toutes les sociétés : seul qui les gère toutes l'écrit. */
  readonly canWriteSiteTexts: boolean;
}

/** L'enregistrement remplace le brouillon entier. Rien ne change en ligne avant de publier. */
export interface WriteFolieEventLegalTextPayload {
  readonly version: number;
  readonly title: FolieEventTextInput;
  readonly articles: readonly {
    readonly heading: FolieEventTextInput;
    readonly body: FolieEventTextInput;
  }[];
}

export interface PublishFolieEventLegalTextPayload {
  readonly version: number;
}
