/**
 * **« La liste a changé »** — ce que le bloc dit à qui en dépend, sans savoir
 * qui c'est (`documentation/pim/plan-les-allergenes-sortent-du-referentiel.md`,
 * § 5.2). Le référentiel l'implémente : il réémet les fiches vers la boutique.
 *
 * ⚠️ Appelé APRÈS la transaction du geste, jamais dedans : la réémission prend
 * une transaction par fiche. Une création n'appelle rien — aucune fiche ne cite
 * encore ce qui vient de naître.
 */
export abstract class AllergenListFollower {
  abstract listChanged(): Promise<void>;
}
