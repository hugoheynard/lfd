/**
 * Ce que le site lit d'une soirée, en deux lectures qui ne se mélangent pas.
 *
 * {@link PublishedEvent} se garde en cache et s'écrit dans le HTML : **ni prix,
 * ni places**, son type n'a pas de champ pour eux. {@link LiveSale} les porte,
 * et ne se lit que dans le navigateur.
 */
export interface PublishedEvent {
  readonly slug: string;
  readonly status: 'published' | 'paused' | 'cancelled';
  readonly title: string;
  readonly text: string | null;
  readonly posterUrl: string | null;
  readonly venue: { readonly name: string; readonly line1: string; readonly city: string } | null;
  readonly sessions: readonly {
    readonly id: string;
    readonly doorsAt: string;
    readonly startsAt: string;
    readonly endsAt: string;
  }[];
  readonly ticketTypes: readonly {
    readonly id: string;
    readonly name: string;
    readonly maxPerOrder: number;
  }[];
}

export interface LiveSale {
  readonly ticketTypes: readonly {
    readonly id: string;
    readonly priceCents: number;
    /** `null` : le tarif n'a pas de quota. */
    readonly remaining: number | null;
  }[];
}

/** Le point d'entrée nommé de l'API, seul accès du rendu serveur aux données. */
export interface PublishedEventsReader {
  find(slug: string): Promise<PublishedEvent | null>;
}

/** Ce que le Worker remet à Angular pour un rendu. */
export interface RenderContext {
  readonly events: PublishedEventsReader;
}
