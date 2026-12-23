import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { ScopedJournal } from "../../platform/journal/scoped-journal.js";

/**
 * **Le journal de la liste des allergènes** — ce que le bloc déclare vouloir
 * tracer, sans savoir qui l'écrit. La mécanique est commune
 * ({@link ScopedJournal}) ; le vocabulaire est ici. Ce qu'une fiche ou un
 * ingrédient DÉCLARE est un fait du référentiel, pas de la liste.
 */
export type AllergensSubjectType = "allergen_category" | "allergen_entry";

/** Des valeurs déjà écrites au journal : leurs noms ne changent pas. */
export const ALLERGEN_EVENTS = {
  /**
   * Ce que l'équipe ajoute à la liste, et ce qu'elle en retire.
   *
   * Il entre au journal pour la raison qui vaut déjà pour les appellations, en
   * plus fort : un allergène est une mention RÉGLEMENTAIRE. « Depuis quand ce
   * code est-il proposé à la saisie », « qui a retiré celui-ci du référentiel »
   * sont des questions qu'on peut avoir à défendre, et elles n'ont de réponse
   * que si le geste est inscrit.
   *
   * ⚠️ Aucun de ces faits ne peut porter sur une ligne OFFICIELLE : les 30
   * codes GS1 et les 15 catégories semées sont inaltérables — l'agrégat le
   * refuse, et un trigger le tient en base. Ce que ce flux raconte est donc
   * l'histoire du référentiel **maison**, et de lui seul.
   */
  allergenCategoryCreated: "allergen_category.created",
  allergenCategoryRenamed: "allergen_category.renamed",
  /**
   * Le rang d'affichage a bougé. Tracé comme le reste bien qu'il soit sans
   * portée réglementaire : c'est le seul geste qu'une catégorie OFFICIELLE
   * accepte, donc le seul qui puisse toucher une ligne du droit.
   */
  allergenCategoryReordered: "allergen_category.reordered",
  /**
   * Retirée de ce qu'on PROPOSE, jamais de ce qu'on reconnaît (D2 bis) : les
   * déclarations qui citent ses entrées restent valides.
   */
  allergenCategoryArchived: "allergen_category.archived",
  allergenCategoryRestored: "allergen_category.restored",
  allergenEntryCreated: "allergen_entry.created",
  /** Libellé et/ou rattachement. Le code n'y est pas : c'est une identité. */
  allergenEntryUpdated: "allergen_entry.updated",
  allergenEntryArchived: "allergen_entry.archived",
  allergenEntryRestored: "allergen_entry.restored",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export interface AllergensJournalEntry {
  /** Un des {@link ALLERGEN_EVENTS}. */
  readonly type: JournalFactType;
  readonly subjectType: AllergensSubjectType;
  readonly subjectId: string;
  readonly payload: Record<string, unknown>;
}

/** **Bloquant** : la trace part dans la transaction de la décision qu'elle décrit. */
export abstract class AllergensJournal extends ScopedJournal<AllergensJournalEntry> {}
