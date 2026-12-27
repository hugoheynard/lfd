import type { FolieEventDoorTicketView, FolieEventPublicText } from '@lfd/folie-event-contracts';

import type { Verdict } from './data/judge';

const CLOCK = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});

/** « 23:12 », à l'heure du lieu. */
export function clockLabel(at: string | Date): string {
  return CLOCK.format(new Date(at));
}

const DAY = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

export function dayLabel(at: string): string {
  return DAY.format(new Date(at));
}

/** L'équipe lit le français ; un texte qui n'existe qu'en une autre langue se montre quand même. */
export function textOf(text: FolieEventPublicText): string {
  return text.fr ?? Object.values(text).find((value) => typeof value === 'string') ?? '';
}

/** Qui tient ce billet : la personne attribuée, sinon l'acheteur. */
export function guestOf({ attendeeName, holderName }: FolieEventDoorTicketView): string {
  return attendeeName ?? holderName;
}

/** « Invité de Ana Lopez », quand le billet n'est pas attribué à quelqu'un. */
export function hostOf({ attendeeName, holderName }: FolieEventDoorTicketView): string | null {
  return attendeeName === null || attendeeName === holderName ? null : `Invité de ${holderName}`;
}

/** Ce que l'écran plein dit d'un verdict. */
export interface VerdictText {
  readonly title: string;
  readonly detail: string;
}

export function verdictText({ kind, earlier }: Verdict): VerdictText {
  switch (kind) {
    case 'enter':
      return { title: 'Entrez', detail: '' };
    case 'already_in':
      return { title: 'Déjà entré', detail: earlierText(earlier) };
    case 'cancelled':
      return { title: 'Billet annulé', detail: 'Il n’est plus valable.' };
    case 'given':
      return {
        title: 'Billet donné',
        detail: 'La personne qui l’a reçu a un autre QR : demandez le nouveau billet.',
      };
    case 'resold':
      return {
        title: 'Billet revendu',
        detail: 'La personne qui l’a acheté a un autre QR.',
      };
    case 'not_listed':
      return {
        title: 'Pas dans la liste',
        detail:
          'Un vrai billet, mais pour une autre soirée, ou pris depuis la dernière mise à jour de ce téléphone.',
      };
    case 'forged':
      return { title: 'Faux billet', detail: 'Ce QR ne vient pas de nous.' };
    case 'withdrawn':
      return {
        title: 'Billet à faire renvoyer',
        detail:
          'Ce QR n’est plus accepté. Cherchez la personne par son nom, et faites-lui renvoyer son billet.',
      };
    case 'unverifiable':
      return {
        title: 'À vérifier',
        detail: 'Ce téléphone ne peut pas contrôler la signature de ce billet.',
      };
    case 'not_a_ticket':
      return { title: 'Pas un billet', detail: 'Ce code n’est pas un billet Folie Events.' };
  }
}

function earlierText(earlier: Verdict['earlier']): string {
  if (earlier === null) {
    return 'Ce billet a déjà servi.';
  }
  const where = earlier.here ? 'ici' : (earlier.door ?? 'par une autre porte');
  return `À ${clockLabel(earlier.at)}, ${where}.`;
}

/** « 1 entré sur 340 billets ». */
export function enteredLabel(entered: number, expected: number): string {
  return `${String(entered)} ${entered > 1 ? 'entrés' : 'entré'} sur ${String(expected)} ${expected > 1 ? 'billets' : 'billet'}`;
}

/** « 1 passage », « 12 passages ». */
export function passagesLabel(count: number): string {
  return `${String(count)} ${count > 1 ? 'passages' : 'passage'}`;
}

/** « Le serveur n'a pas 1 passage » : une phrase juste au singulier comme au pluriel. */
export function missingLabel(count: number): string {
  return `Le serveur n’a pas reçu ${passagesLabel(count)}`;
}
