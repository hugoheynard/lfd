import type { Ticket, TicketEntryOutcome } from "../../tickets/domain/ticket.js";

/** Une entrée avec billet, une entrée sans billet, une sortie. Des valeurs écrites. */
export type DoorPassageKind = "ticket_entry" | "walk_in" | "exit";

/**
 * Le classement d'un passage (`plan-e3.md`, § 2). Seuls `admitted`,
 * `walk_in` et `exit` ne se signalent pas à l'équipe.
 */
export type DoorPassageOutcome = TicketEntryOutcome | "foreign" | "unknown" | "walk_in" | "exit";

/**
 * Le billet désigné par le téléphone : par le jeton du QR, que le serveur
 * vérifie aussi (`ticketId` vaut alors `null` si la signature est fausse),
 * ou par son identifiant, trouvé par une recherche.
 */
export type DesignatedTicket =
  | { readonly by: "qr"; readonly ticketId: string | null }
  | { readonly by: "id"; readonly ticketId: string };

/** Un passage tel que le téléphone le rapporte, l'heure dite par lui. */
export type ReportedPassage =
  | {
      readonly clientId: string;
      readonly deviceAt: Date;
      readonly kind: "ticket_entry";
      readonly ticket: DesignatedTicket;
    }
  | { readonly clientId: string; readonly deviceAt: Date; readonly kind: "walk_in" | "exit" };

/** L'accès qui dépose : le mur, et la fenêtre dans laquelle un passage est « pendant le service ». */
export interface DoorDepositor {
  readonly accessId: string;
  readonly legalEntityId: string;
  readonly sessionId: string;
  readonly createdAt: Date;
  readonly scanUntil: Date;
}

/** Un passage enregistré : le fait, son classement, et les deux heures. */
export interface DoorPassage {
  readonly accessId: string;
  readonly clientId: string;
  readonly legalEntityId: string;
  readonly sessionId: string;
  readonly kind: DoorPassageKind;
  readonly ticketId: string | null;
  readonly outcome: DoorPassageOutcome;
  /** L'heure du téléphone : pour l'affichage, rien ne se décide dessus. */
  readonly deviceAt: Date;
  /** L'heure du serveur, celle qui ordonne. */
  readonly receivedAt: Date;
  /** Fait, selon le téléphone, hors de `[création de l'accès, scan_until]`. */
  readonly afterService: boolean;
}

const PASSAGE_SEPARATOR = ":";

/**
 * Le passage qui fait entrer un billet, tel que le billet le nomme : l'accès
 * et l'identifiant du téléphone, joints par `:`.
 */
export function passageRef(accessId: string, clientId: string): string {
  return `${accessId}${PASSAGE_SEPARATOR}${clientId}`;
}

/** L'accès que nomme {@link passageRef} ; `null` : pas de passage. */
export function accessOfPassage(ref: string | null): string | null {
  const end = ref?.indexOf(PASSAGE_SEPARATOR) ?? -1;
  return ref === null || end <= 0 ? null : ref.slice(0, end);
}

/**
 * **Enregistre un passage** (`plan-e3.md`, § 2) : il n'est jamais refusé, il
 * est classé. Un billet se juge dans le mur de l'accès :
 * - signature fausse, ou identifiant qui n'est pas de la société : `unknown` ;
 * - QR signé mais billet hors de la société : `foreign` — la signature est
 *   commune à toutes les sociétés, elle ne prouve que l'existence du billet,
 *   et rien d'autre n'en est lu ;
 * - billet d'une autre séance de la société : `foreign` ;
 * - sinon, l'agrégat décide : `admitted`, `duplicate` ou `cancelled`.
 *
 * @param tickets les billets du lot, lus dans la société de l'accès et
 *   verrouillés ; `markEntered` les mute.
 */
export function recordPassage(
  depositor: DoorDepositor,
  reported: ReportedPassage,
  tickets: ReadonlyMap<string, Ticket>,
  receivedAt: Date,
): DoorPassage {
  const { accessId, legalEntityId, sessionId } = depositor;
  const base = {
    accessId,
    clientId: reported.clientId,
    legalEntityId,
    sessionId,
    deviceAt: reported.deviceAt,
    receivedAt,
    afterService: afterService(depositor, reported.deviceAt),
  };
  if (reported.kind !== "ticket_entry") {
    return { ...base, kind: reported.kind, ticketId: null, outcome: reported.kind };
  }
  const { ticket } = reported;
  const found = ticket.ticketId === null ? undefined : tickets.get(ticket.ticketId);
  return {
    ...base,
    kind: "ticket_entry",
    ticketId: ticket.ticketId,
    outcome: entryOutcome(
      ticket,
      found,
      depositor,
      passageRef(accessId, reported.clientId),
      receivedAt,
    ),
  };
}

function entryOutcome(
  designated: DesignatedTicket,
  found: Ticket | undefined,
  { sessionId }: DoorDepositor,
  passage: string,
  at: Date,
): DoorPassageOutcome {
  if (designated.ticketId === null) {
    return "unknown";
  }
  if (found === undefined) {
    return designated.by === "qr" ? "foreign" : "unknown";
  }
  if (found.sessionId !== sessionId) {
    return "foreign";
  }
  return found.markEntered(at, passage);
}

function afterService({ createdAt, scanUntil }: DoorDepositor, deviceAt: Date): boolean {
  const time = deviceAt.getTime();
  return time > scanUntil.getTime() || time < createdAt.getTime();
}

/** Ce qu'un lot ajoute au compteur de la séance. */
export interface PresenceDelta {
  readonly ticketEntries: number;
  readonly walkIns: number;
  readonly exits: number;
}

/**
 * Chaque passage compte : une personne entrée avec un billet en double, annulé
 * ou d'ailleurs est entrée quand même (§ 2), et le compteur dit qui est là.
 */
export function presenceDeltaOf(passages: readonly DoorPassage[]): PresenceDelta {
  const count = (kind: DoorPassageKind) => passages.filter((p) => p.kind === kind).length;
  return { ticketEntries: count("ticket_entry"), walkIns: count("walk_in"), exits: count("exit") };
}
