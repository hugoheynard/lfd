import { IllegalEventTransitionError } from "../errors/event-errors.js";

export type EventStatus = "draft" | "published" | "paused" | "cancelled" | "archived";

export type EventTransition =
  "publish" | "withdraw" | "pause" | "resume" | "cancel" | "archive" | "restore";

/**
 * Les seuls passages permis. Un événement annulé ne repart de nulle part, et
 * une annulation suppose qu'il ait été publié : un brouillon s'archive.
 */
const TRANSITIONS: Readonly<
  Record<EventTransition, { readonly from: readonly EventStatus[]; readonly to: EventStatus }>
> = {
  publish: { from: ["draft"], to: "published" },
  withdraw: { from: ["published", "paused"], to: "draft" },
  pause: { from: ["published"], to: "paused" },
  resume: { from: ["paused"], to: "published" },
  cancel: { from: ["published", "paused"], to: "cancelled" },
  archive: { from: ["draft"], to: "archived" },
  restore: { from: ["archived"], to: "draft" },
};

/** Le passage est-il déjà fait ? C'est ce que trouve un envoi rejoué. */
export function alreadyDone(status: EventStatus, transition: EventTransition): boolean {
  return TRANSITIONS[transition].to === status;
}

/** @throws {IllegalEventTransitionError} ce passage n'existe pas depuis cet état. */
function statusAfter(status: EventStatus, transition: EventTransition, title: string): EventStatus {
  const { from, to } = TRANSITIONS[transition];
  if (!from.includes(status)) {
    throw new IllegalEventTransitionError(title, status, transition);
  }
  return to;
}

/** Pourquoi une date de rendez-vous est écartée. Un événement isolé n'en a pas. */
export type SetAsideReason = "skipped" | "out_of_period";

export interface Standing {
  readonly status: EventStatus;
  /** Le motif, si et seulement si l'événement est annulé. */
  readonly cancellationReason: string | null;
  /** La raison, si et seulement si une date de rendez-vous est archivée. */
  readonly archiveReason: SetAsideReason | null;
}

export const DRAFT: Standing = { status: "draft", cancellationReason: null, archiveReason: null };

/** @throws {IllegalEventTransitionError} ce passage n'existe pas depuis cet état. */
export function standingAfter(
  { status }: Standing,
  transition: EventTransition,
  title: string,
  why: Partial<Omit<Standing, "status">> = {},
): Standing {
  return { ...DRAFT, ...why, status: statusAfter(status, transition, title) };
}

/** Publié ou suspendu : il doit rester publiable à chaque écriture. */
export function isOnline(status: EventStatus): boolean {
  return status === "published" || status === "paused";
}
