import type { CounterParticularCard } from '@lfd/backoffice-contracts';

/**
 * **Les coordonnées d'une fiche particulier, à l'écran**
 * (`commande-particulier-reglee-en-boutique.md`, § 8.5) : l'e-mail est facultatif,
 * et son absence se dit — « sans e-mail » — plutôt que rien.
 */

/** Le mot d'une fiche ouverte sans adresse. */
export const WITHOUT_EMAIL = 'sans e-mail';

/** `hasEmail` quand le serveur le sert ; sinon, une adresse masquée non vide. */
export function hasEmailOf(card: CounterParticularCard): boolean {
  return card.hasEmail ?? card.maskedEmail !== '';
}

/** « j***@gmail.com · 06 •• •• •• 12 », ou « sans e-mail · 06 … ». */
export function contactLineOf(card: CounterParticularCard): string {
  return [hasEmailOf(card) ? card.maskedEmail : WITHOUT_EMAIL, card.maskedPhone]
    .filter((part) => part !== '')
    .join(' · ');
}
