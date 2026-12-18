import { signal } from '@angular/core';
import type { CounterParticularSettlement } from '@lfd/backoffice-contracts';

/**
 * **Le mode de règlement d'une commande particulier notée au comptoir**
 * (`commande-particulier-reglee-en-boutique.md`, § 8.1–8.2). Trois lieux hors de chez
 * nous : notre système ne sait jamais qu'il a encaissé, il note seulement où.
 * Le lien de paiement (§ 6) n'est pas bâti : l'écran le montre grisé.
 */
export type ParticularSettlementMode = 'shop_till' | 'shop_till_prepaid' | 'third_party_app';

/** La valeur « Autre » de la liste des applications : un nom écrit à la main. */
export const OTHER_APP_CHOICE = 'other';

/** Le nom d'une application « Autre » : 1 à 60 caractères (§ 2). */
export const THIRD_PARTY_APP_NAME_MAX_LENGTH = 60;

/** La référence que l'application donne à la commande : au plus 80 caractères (§ 2). */
export const THIRD_PARTY_REFERENCE_MAX_LENGTH = 80;

/** L'état du choix en cours de saisie, lu par le panier et par la page. */
export class ParticularSettlementDraft {
  readonly mode = signal<ParticularSettlementMode>('shop_till');
  /** L'identifiant d'une application de la liste, `OTHER_APP_CHOICE`, ou `null` tant que rien n'est choisi. */
  readonly appChoice = signal<string | null>(null);
  /** Le nom de l'application choisie dans la liste, pour les mentions ; `null` sinon. */
  readonly listedAppName = signal<string | null>(null);
  readonly otherName = signal('');
  readonly reference = signal('');

  /** Le client suivant : on repart du règlement à la réception. */
  clear(): void {
    this.mode.set('shop_till');
    this.appChoice.set(null);
    this.listedAppName.set(null);
    this.otherName.set('');
    this.reference.set('');
  }
}

/** Ce que le choix a décidé, figé — la forme que lisent les fonctions pures. */
export interface ParticularSettlementChoice {
  readonly mode: ParticularSettlementMode;
  readonly appChoice: string | null;
  readonly listedAppName: string | null;
  readonly otherName: string;
  readonly reference: string;
}

export function settlementChoiceOf(draft: ParticularSettlementDraft): ParticularSettlementChoice {
  return {
    mode: draft.mode(),
    appChoice: draft.appChoice(),
    listedAppName: draft.listedAppName(),
    otherName: draft.otherName(),
    reference: draft.reference(),
  };
}

/**
 * Le règlement envoyé au devis et à la passation, ou `null` tant que
 * l'application tierce n'est pas désignée. Une référence blanche part
 * absente : elle se complète plus tard, une fois.
 */
export function settlementPayloadOf(
  choice: ParticularSettlementChoice,
): CounterParticularSettlement | null {
  if (choice.mode !== 'third_party_app') {
    return { venue: choice.mode };
  }
  const reference = choice.reference.trim();
  const withReference = reference === '' ? {} : { orderReference: reference };
  if (choice.appChoice === null) {
    return null;
  }
  if (choice.appChoice === OTHER_APP_CHOICE) {
    const appName = choice.otherName.trim();
    return appName === '' ? null : { venue: 'third_party_app', appName, ...withReference };
  }
  return { venue: 'third_party_app', appId: choice.appChoice, ...withReference };
}

/** Ce qui empêche de valider côté règlement, dit en clair. */
export function settlementBlockersOf(choice: ParticularSettlementChoice): readonly string[] {
  if (choice.mode !== 'third_party_app') {
    return [];
  }
  if (choice.appChoice === null) {
    return ['Application tierce à choisir.'];
  }
  if (choice.appChoice === OTHER_APP_CHOICE && choice.otherName.trim() === '') {
    return ['Nom de l’application tierce à écrire.'];
  }
  return [];
}

/** La mention du panier, et de la commande notée : où l'argent est ou sera pris. */
export function settlementMentionOf(
  mode: ParticularSettlementMode,
  appName: string | null,
): string {
  switch (mode) {
    case 'shop_till':
      return 'À régler à la caisse de la boutique, au retrait.';
    case 'shop_till_prepaid':
      return 'Déjà réglée à la caisse de la boutique : rien à encaisser au retrait.';
    case 'third_party_app':
      return appName === null || appName === ''
        ? 'Déjà réglée par une application tierce : rien à encaisser au retrait.'
        : `Déjà réglée par ${appName} : rien à encaisser au retrait.`;
  }
}

/** Le nom de l'application désignée — de la liste ou « Autre » ; `null` sans choix. */
export function chosenAppNameOf(choice: ParticularSettlementChoice): string | null {
  if (choice.appChoice === null) {
    return null;
  }
  const name =
    choice.appChoice === OTHER_APP_CHOICE ? choice.otherName.trim() : (choice.listedAppName ?? '');
  return name === '' ? null : name;
}
