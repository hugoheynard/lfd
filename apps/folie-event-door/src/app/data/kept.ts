import type {
  FolieEventDoorOpenedView,
  FolieEventDoorSentKind,
  FolieEventDoorSentOutcome,
  FolieEventDoorSessionView,
  FolieEventDoorTicketTypeView,
} from '@lfd/folie-event-contracts';

/** L'accès de ce téléphone, gardé jusqu'à ce que tout soit reçu. */
export interface KeptAccess extends FolieEventDoorOpenedView {
  readonly accessId: string;
  /**
   * `open` : on scanne ; `over` : la séance est finie, il reste à envoyer ;
   * `cut` : le serveur ne reconnaît plus ce téléphone.
   */
  readonly state: 'open' | 'over' | 'cut';
  /** Le curseur vit ici et non avec la séance : déposer le demande encore après la fin. */
  readonly cursor: string;
  /** Ce qu'il faut ajouter à l'horloge du téléphone, en millisecondes. */
  readonly clockOffset: number;
  /** Les refus suivis d'effet : un nombre seul. Absent : aucun, ou une version qui ne comptait pas. */
  readonly refusals?: number | undefined;
}

/** Les trois comptes d'une séance. */
export interface PresenceCounts {
  readonly ticketEntries: number;
  readonly walkIns: number;
  readonly exits: number;
}

/** La séance, sans ses billets ni son curseur. */
export interface KeptSession extends Pick<
  FolieEventDoorSessionView,
  'session' | 'doors' | 'verificationKeys'
> {
  /** Les clés retirées ; absent d'une séance gardée par une version qui ne les lisait pas. */
  readonly withdrawnKids?: readonly string[] | undefined;
  readonly ticketTypes: readonly FolieEventDoorTicketTypeView[];
  /** Le compteur du serveur **au curseur de l'accès**. */
  readonly presence: PresenceCounts;
}

/** Un passage fait à ce téléphone. Aucun nom : il reste après l'effacement de la liste. */
export interface KeptPassage {
  readonly clientId: string;
  readonly kind: FolieEventDoorSentKind;
  /** L'heure corrigée du passage, ISO. */
  readonly deviceAt: string;
  /** Le jeton du QR, tel que lu ; `null` : trouvé par son nom, ou sans billet. */
  readonly qr: string | null;
  readonly ticketId: string | null;
  /** Fait entrer malgré un refus affiché : l'équipe le sait déjà. */
  readonly forced: boolean;
  /** Le classement du serveur ; `null` : pas encore reçu. */
  readonly outcome: FolieEventDoorSentOutcome | null;
  /**
   * Revenu dans les changements, donc déjà dans le compteur du serveur. Distinct
   * d'`outcome` : un gros lot est classé avant de revenir, et une réponse perdue
   * laisse un passage revenu sans son classement.
   */
  readonly seen: boolean;
  /** Refusé seul par le serveur : montré, et renvoyé sur un geste. */
  readonly setAside: boolean;
}

/** Ce passage attend-il encore le serveur ? */
export function isWaiting({ outcome, setAside }: KeptPassage): boolean {
  return outcome === null && !setAside;
}

/** L'accès que nomme un jeton `<accessId>.<secret>`. */
export function accessIdOf(token: string): string {
  return token.split('.', 1)[0] ?? '';
}
