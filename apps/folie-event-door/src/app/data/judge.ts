import type { FolieEventDoorTicketView } from '@lfd/folie-event-contracts';

import type { KeptPassage, KeptSession } from './kept';
import type { SignatureCheck } from './ticket-verifier';

/** Ce que la caméra ou la recherche désigne. */
export type Designated =
  | { readonly by: 'other_code' }
  | {
      readonly by: 'qr';
      readonly qr: string;
      readonly ticketId: string;
      readonly signature: SignatureCheck;
    }
  | { readonly by: 'search'; readonly ticketId: string };

export type VerdictKind =
  | 'enter'
  | 'not_a_ticket'
  | 'unverifiable'
  | 'forged'
  | 'withdrawn'
  | 'not_listed'
  | 'cancelled'
  | 'given'
  | 'resold'
  | 'already_in';

/**
 * Ce que la porte fait d'un verdict : laisser entrer, **vérifier**, ou refuser.
 * Un billet hors liste ou non contrôlable n'est souvent pas une fraude (décidé
 * par Hugo le 2027-01-01) : il se cherche avant de se refuser.
 */
export type VerdictLevel = 'enter' | 'check' | 'refuse';

export function levelOf(kind: VerdictKind): VerdictLevel {
  switch (kind) {
    case 'enter':
      return 'enter';
    case 'not_listed':
    case 'unverifiable':
      return 'check';
    default:
      return 'refuse';
  }
}

/** La première entrée d'un billet, pour la dire à la porte. */
export interface EarlierEntry {
  readonly at: string;
  /** Le nom de la porte ; `null` : une porte ouverte depuis le chargement de la liste. */
  readonly door: string | null;
  readonly here: boolean;
}

export interface Verdict {
  readonly kind: VerdictKind;
  readonly designated: Designated;
  /** Le billet de la liste ; `null` : elle ne le connaît pas. */
  readonly ticket: FolieEventDoorTicketView | null;
  readonly earlier: EarlierEntry | null;
}

/** Ce que le téléphone sait à l'instant de juger. */
export interface Known {
  readonly session: Pick<KeptSession, 'doors'>;
  readonly tickets: ReadonlyMap<string, FolieEventDoorTicketView>;
  /** Les entrées faites ici, par billet. */
  readonly entriesHere: ReadonlyMap<string, KeptPassage>;
}

/**
 * **Le verdict d'un billet**, sur ce que le téléphone sait
 * (`plan-scan.md`, § 3). Pur : aucune écriture, aucun appel.
 */
export function judge(designated: Designated, known: Known): Verdict {
  if (designated.by === 'other_code') {
    return { kind: 'not_a_ticket', designated, ticket: null, earlier: null };
  }
  const ticket = known.tickets.get(designated.ticketId) ?? null;
  const verdict = (kind: VerdictKind, earlier: EarlierEntry | null = null): Verdict => ({
    kind,
    designated,
    ticket,
    earlier,
  });
  if (
    designated.by === 'qr' &&
    (designated.signature === 'forged' || designated.signature === 'withdrawn')
  ) {
    // Un faux ne montre pas le nom du billet qu'il imite, et une clé volée en signe de parfaits.
    return { kind: designated.signature, designated, ticket: null, earlier: null };
  }
  if (designated.by === 'qr' && designated.signature !== 'genuine') {
    return verdict('unverifiable');
  }
  // Un passage fait ici l'emporte sur la liste reçue : elle peut encore dire « valide ».
  const passage = known.entriesHere.get(designated.ticketId);
  const here = passage && { at: passage.deviceAt, door: null, here: true };
  if (ticket === null) {
    return here === undefined ? verdict('not_listed') : verdict('already_in', here);
  }
  if (ticket.state === 'cancelled') {
    return verdict(ticket.given ? 'given' : ticket.resold ? 'resold' : 'cancelled');
  }
  if (here !== undefined) {
    return verdict('already_in', here);
  }
  return ticket.state === 'used'
    ? verdict('already_in', earlierElsewhere(ticket, known.session))
    : verdict('enter');
}

function earlierElsewhere(
  { firstEntryAt, firstEntryDeviceAt, firstEntryAccessId }: FolieEventDoorTicketView,
  { doors }: Pick<KeptSession, 'doors'>,
): EarlierEntry | null {
  const at = firstEntryDeviceAt ?? firstEntryAt;
  return at === null
    ? null
    : { at, door: doors.find(({ id }) => id === firstEntryAccessId)?.label ?? null, here: false };
}

/** Rafraîchir la liste peut-il changer ce verdict ? */
export function worthRefreshing({ kind, designated }: Verdict): 'changes' | 'full' | null {
  if (kind === 'not_listed') {
    return 'changes';
  }
  return kind === 'unverifiable' && designated.by === 'qr' && designated.signature === 'unknown_key'
    ? 'full'
    : null;
}
