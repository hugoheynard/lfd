import type { FolieEventPublicEventView } from '@lfd/folie-event-contracts';

/** Le point d'entrée nommé de `lfd-api`, seul accès du Worker aux données. */
export interface PublishedEventPages {
  /** La page, ou `null` si elle n'existe pas pour le public. */
  find(slug: string): Promise<FolieEventPublicEventView | null>;
  /** Les adresses qui répondent, anciennes comprises. */
  addresses(): Promise<readonly string[]>;
}

/** Ce que le Worker a lu pour une page d'événement. */
export type EventReading =
  | { readonly kind: 'found'; readonly event: FolieEventPublicEventView }
  | { readonly kind: 'missing' }
  /** L'API n'a pas répondu : la page le dit, et ne se garde pas. */
  | { readonly kind: 'unreadable' };

/** Ce que le Worker remet à Angular pour un rendu ; `null` hors d'une page d'événement. */
export interface RenderContext {
  readonly reading: EventReading | null;
}
