import type { LocalizedText as FolieEventText } from "../../shared/domain/localized-text.js";

/**
 * Une soirée dans la liste publique : de quoi la montrer et y mener. Cette
 * forme vit dans l'API tant qu'aucun écran ne la lit ; la page et la vente en
 * direct sont dans `@lfd/folie-event-contracts`, que le site lit.
 */
export interface FolieEventPublicEventSummaryView {
  /** L'adresse de sa page. */
  readonly slug: string;
  readonly title: FolieEventText;
  readonly posterUrl: string | null;
  readonly posterColor: string | null;
  /** Le début de sa prochaine séance. */
  readonly startsAt: string;
  readonly venue: { readonly name: string; readonly city: string } | null;
}
