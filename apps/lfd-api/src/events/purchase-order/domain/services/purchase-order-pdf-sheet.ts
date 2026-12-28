import {
  BOLD,
  type Doc,
  LEFT,
  put,
  REGULAR,
  WIDTH,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import { CONTENT_BOTTOM, type PaperPages } from "../../../../platform/pdf/paper-pages.js";

export interface SheetText {
  readonly size: number;
  readonly bold?: boolean;
  readonly color?: string;
}

/**
 * **Le curseur du bon** : où écrire ensuite, et la hauteur qu'un texte prendra.
 * Tout ce qui s'écrit ici a été saisi par quelqu'un, donc se mesure avant d'être posé.
 */
export class PurchaseOrderSheet {
  y: number;

  constructor(
    readonly doc: Doc,
    readonly pages: PaperPages,
    title: string,
  ) {
    this.y = pages.open(title);
  }

  /** Tourne la page si `height` ne tient plus. */
  room(height: number): void {
    this.y = this.pages.room(this.y, height);
  }

  fits(height: number): boolean {
    return this.y + height <= CONTENT_BOTTOM;
  }

  heightOf(text: string, style: SheetText, width: number): number {
    return this.doc
      .font(style.bold === true ? BOLD : REGULAR)
      .fontSize(style.size)
      .heightOfString(printable(text), { width });
  }

  /** Écrit sans bouger le curseur ; rend la hauteur prise. */
  putAt(text: string, x: number, y: number, style: SheetText, width: number): number {
    const height = this.heightOf(text, style, width);
    put(this.doc, printable(text), x, y, { ...style, width });
    return height;
  }

  /** Écrit sur toute la largeur, puis descend. */
  text(text: string, style: SheetText & { readonly gap: number }): void {
    const { gap, ...look } = style;
    this.room(this.heightOf(text, look, WIDTH));
    this.y += this.putAt(text, LEFT, this.y, look, WIDTH) + gap;
  }
}

/**
 * Les polices du PDF ne connaissent ni les accents décomposés d'un texte collé
 * depuis un Mac, ni les espaces fines : ils sortiraient en signes parasites.
 */
function printable(text: string): string {
  return text.normalize("NFC").replace(/[\u2009\u202F]/gu, "\u00A0");
}
