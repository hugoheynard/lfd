import type {
  FolieEventTicketingKeyPurpose,
  FolieEventTicketingKeyState,
  FolieEventTicketingKeyView,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

import { startLabel } from './labels';

/** De quoi reconnaître une clé, sans en montrer davantage. */
const NUMBER_LENGTH = 8;

/** Ce que l'écran dit de chaque usage. */
export interface PurposeWords {
  readonly title: string;
  readonly subtitle: string;
  /** Changer la clé : rien ne casse, et quand la neuve sert. */
  readonly rotation: string;
  readonly rotated: string;
  /** Ce que retirer une clé détruit, et quoi faire ensuite. */
  readonly withdrawal: readonly string[];
}

const NOT_WHILE_UPDATING =
  'Ne le faites pas pendant une mise à jour du serveur : l’ancienne version pourrait encore l’utiliser.';

export const PURPOSE_WORDS: Readonly<Record<FolieEventTicketingKeyPurpose, PurposeWords>> = {
  ticket_qr: {
    title: 'Le QR des billets',
    subtitle: 'Cette clé signe chaque QR : c’est ainsi que la porte reconnaît un vrai billet.',
    rotation:
      'Rien ne casse : les billets déjà envoyés marchent toujours. La clé neuve servira 48 heures plus tard, le temps que les téléphones de la porte la reçoivent.',
    rotated: 'Clé neuve enregistrée. Les billets déjà envoyés marchent toujours.',
    withdrawal: [
      'Tous les billets signés par cette clé seront refusés à l’entrée. Il faudra les renvoyer.',
      'Renvoyez aussi ceux des dernières 24 heures : des e-mails déjà en route portent encore l’ancien QR.',
      'Un téléphone de la porte sans réseau ne l’apprendra qu’à son retour. D’ici là, il accepte encore ces billets.',
      NOT_WHILE_UPDATING,
    ],
  },
  access_link: {
    title: 'Les liens envoyés par e-mail',
    subtitle: 'Cette clé signe « mes billets », les invitations et les liens de table.',
    rotation:
      'Rien ne casse : les liens déjà envoyés marchent toujours. La clé neuve servira aussitôt.',
    rotated: 'Clé neuve en service. Les liens déjà envoyés marchent toujours.',
    withdrawal: [
      'Les liens « mes billets », les invitations et les liens de table signés par cette clé cesseront de marcher.',
      'Il faudra les renvoyer. Les QR des billets, eux, marchent toujours.',
      NOT_WHILE_UPDATING,
    ],
  },
};

/** Le début de son numéro. */
export function keyNumber(id: string): string {
  return id.slice(0, NUMBER_LENGTH);
}

export interface KeyStateWords {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
  /** Ce qui suit l'état : une date, ou ce qu'il veut dire. */
  readonly detail: string | null;
}

type StateReader = (
  key: FolieEventTicketingKeyView,
  purpose: FolieEventTicketingKeyPurpose,
) => KeyStateWords;

const STATES: Readonly<Record<FolieEventTicketingKeyState, StateReader>> = {
  signing: () => ({ label: 'Sert en ce moment', variant: 'success', detail: null }),
  waiting: ({ signsFrom }) => ({
    label: 'Prête',
    variant: 'info',
    detail: `servira le ${startLabel(signsFrom)}`,
  }),
  recognized: (_key, purpose) => ({
    label: purpose === 'ticket_qr' ? 'Reconnaît encore ses billets' : 'Reconnaît encore ses liens',
    variant: 'neutral',
    detail: null,
  }),
  unreadable: (_key, purpose) => ({
    label: 'Ne s’ouvre pas',
    variant: 'warning',
    detail:
      purpose === 'ticket_qr'
        ? 'elle reconnaît encore ses billets, mais n’en signe plus'
        : 'ses liens ne marchent pas tant qu’elle ne s’ouvre pas',
  }),
  incoherent: () => ({ label: 'Abîmée', variant: 'alert', detail: 'elle ne sert plus à rien' }),
  withdrawn: ({ withdrawn }) => ({
    label: 'Retirée',
    variant: 'neutral',
    detail: withdrawn === null ? null : `le ${startLabel(withdrawn.at)} par ${who(withdrawn.name)}`,
  }),
};

export function keyStateWords(
  key: FolieEventTicketingKeyView,
  purpose: FolieEventTicketingKeyPurpose,
): KeyStateWords {
  return STATES[key.state](key, purpose);
}

/** « Créée le … par le serveur ». */
export function creationLabel({ createdAt, createdBy }: FolieEventTicketingKeyView): string {
  const author = createdBy.by === 'server' ? 'le serveur' : who(createdBy.name);
  return `Créée le ${startLabel(createdAt)} par ${author}`;
}

function who(name: string | null): string {
  return name ?? 'une personne dont la fiche n’existe plus';
}
