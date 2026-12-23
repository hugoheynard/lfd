/**
 * 🔴 **À OUVRIR APRÈS L'AVIS D'UN JURISTE** sur le texte d'accord et les durées
 * (`service/domain/consent.ts`, `service/domain/retention.ts`). Fermé, un client
 * ne voit pas la liste et ne peut rien déclarer en ligne ; effacer marche toujours.
 */
export const PUBLIC_ANSWERS_OPEN = false;

/** La même décision, injectée : un test éprouve les deux états. */
export class PublicAnswersPolicy {
  constructor(readonly open: boolean) {}
}
