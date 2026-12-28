/**
 * L'unité de vente du catalogue. Le `CHECK event_line_article_shape` de la base
 * admet exactement cette liste.
 */
export const EVENT_SALE_UNITS = ["piece", "weight"] as const;
export type EventSaleUnit = (typeof EVENT_SALE_UNITS)[number];

/**
 * Ce que la ligne compte : un produit du catalogue, dans son unité de vente
 * figée à la saisie, ou une chose libre dans ses propres mots. Jamais les deux.
 */
export type EventLineItem =
  | { readonly kind: "article"; readonly sku: string; readonly saleUnit: EventSaleUnit }
  | { readonly kind: "free"; readonly unit: string };

/** Ce qu'une ligne dit, déjà jugé par {@link EventLineBook}. */
export interface EventLineContent {
  /** « Pains », « Buffet dessert ». */
  readonly section: string | null;
  readonly label: string;
  readonly item: EventLineItem;
  /** En grammes pour un produit vendu au poids. */
  readonly quantity: number;
  readonly note: string | null;
  /** Il manque une information : la ligne ne pourra pas partir sur un bon. */
  readonly incomplete: boolean;
  /** `null` : personne ne la fournit. */
  readonly supplierId: string | null;
}

/** L'état d'une ligne, tel que la base le garde. */
export interface EventLineState extends EventLineContent {
  readonly id: string;
  /** Son rang dans la commande, à partir de zéro. */
  readonly position: number;
  readonly updatedBy: string;
  readonly updatedAt: Date;
  readonly archivedAt: Date | null;
}

/**
 * **Une ligne d'une commande d'événement** : quoi, combien, et qui le fournit.
 * Sans prix. Elle ne se supprime pas, elle s'archive.
 */
export class EventLine {
  private constructor(private state: EventLineState) {}

  static rehydrate(state: EventLineState): EventLine {
    return new EventLine(state);
  }

  get id(): string {
    return this.state.id;
  }

  /** Tout ce qui se garde. */
  get snapshot(): EventLineState {
    return this.state;
  }

  /** Rend `false` quand rien ne change : l'auteur d'avant reste alors le bon. */
  revise(content: EventLineContent, position: number, by: string, at: Date): boolean {
    if (fingerprint(content, position) === fingerprint(this.state, this.state.position)) {
      return false;
    }
    this.state = { ...this.state, ...content, position, updatedBy: by, updatedAt: at };
    return true;
  }

  archive(by: string, at: Date): void {
    this.state = { ...this.state, archivedAt: at, updatedBy: by, updatedAt: at };
  }
}

function fingerprint(content: EventLineContent, position: number): string {
  const { section, label, item, quantity, note, incomplete, supplierId } = content;
  const counted = item.kind === "article" ? [item.sku, item.saleUnit] : [item.unit];
  return JSON.stringify([
    position,
    section,
    label,
    item.kind,
    counted,
    quantity,
    note,
    incomplete,
    supplierId,
  ]);
}
