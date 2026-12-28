import {
  DoorEventNotOpenError,
  DoorOpeningNotFoundError,
  DoorSessionOverError,
  InvalidDoorAccessError,
} from "./door-errors.js";

/** Le code d'ouverture vaut un quart d'heure : le temps de tendre le téléphone (`plan-e3.md`, § 6.1). */
export const OPENING_VALIDITY_MS = 15 * 60_000;
/** Les passages faits se déposent encore sept jours après la séance (§ 3, question 3). */
export const DEPOSIT_GRACE_MS = 7 * 24 * 60 * 60_000;
/** « Porte B », en caractères au plus. */
export const MAX_DOOR_LABEL = 60;

/** Où en est un accès, à un instant : ce que le back-office montre. */
export type DoorAccessState = "pending" | "opened" | "expired" | "revoked";

/** Ce qu'un téléphone peut faire, à un instant. */
export interface DoorRights {
  readonly scan: boolean;
  readonly deposit: boolean;
}

export interface DoorAccessSnapshot {
  readonly id: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly label: string;
  /** La fiche staff de qui l'a créé. */
  readonly createdBy: string;
  readonly createdAt: Date;
  /** L'empreinte du code d'ouverture ; le code n'est gardé nulle part. */
  readonly openingHash: string;
  readonly openingExpiresAt: Date;
  readonly openedAt: Date | null;
  /** L'empreinte du secret de l'appareil, posée à l'ouverture. */
  readonly secretHash: string | null;
  readonly scanUntil: Date;
  readonly depositUntil: Date;
  readonly revokedAt: Date | null;
  readonly revokedBy: string | null;
}

/** La séance, telle que l'accès la juge à sa création. */
export interface DoorAccessSession {
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  /** `closed` : ni publié ni suspendu. */
  readonly status: "published" | "paused" | "closed";
  readonly endsAt: Date;
}

export interface DoorAccessIssue {
  readonly id: string;
  readonly session: DoorAccessSession;
  readonly label: string;
  readonly createdBy: string;
  readonly openingHash: string;
  readonly at: Date;
}

/**
 * **L'accès d'un téléphone de porte** (`plan-e3.md`, § 6.1). Il naît en
 * attente avec l'empreinte d'un code d'ouverture ; le téléphone l'ouvre une
 * fois, dans le quart d'heure, et reçoit son secret. Il scanne jusqu'à la fin
 * de la séance et dépose ses passages sept jours encore. Couper l'accès éteint
 * les deux, aussitôt.
 */
export class DoorAccess {
  private constructor(private state: DoorAccessSnapshot) {}

  /**
   * @throws {InvalidDoorAccessError} un libellé vide ou trop long.
   * @throws {DoorEventNotOpenError} l'événement n'est ni publié ni suspendu.
   * @throws {DoorSessionOverError} la séance est finie.
   */
  static issue({ id, session, label, createdBy, openingHash, at }: DoorAccessIssue): DoorAccess {
    if (session.status === "closed") {
      throw new DoorEventNotOpenError();
    }
    if (at.getTime() >= session.endsAt.getTime()) {
      throw new DoorSessionOverError();
    }
    return new DoorAccess({
      id,
      legalEntityId: session.legalEntityId,
      eventId: session.eventId,
      sessionId: session.sessionId,
      label: doorLabel(label),
      createdBy,
      createdAt: at,
      openingHash,
      openingExpiresAt: new Date(at.getTime() + OPENING_VALIDITY_MS),
      openedAt: null,
      secretHash: null,
      scanUntil: session.endsAt,
      depositUntil: new Date(session.endsAt.getTime() + DEPOSIT_GRACE_MS),
      revokedAt: null,
      revokedBy: null,
    });
  }

  /** Relit un accès gardé ; le libellé se revalide. */
  static restore(snapshot: DoorAccessSnapshot): DoorAccess {
    return new DoorAccess({ ...snapshot, label: doorLabel(snapshot.label) });
  }

  get id(): string {
    return this.state.id;
  }

  /**
   * Le téléphone lit le code : l'accès reçoit l'empreinte de son secret. Une
   * seule fois, dans le quart d'heure, et pas une fois coupé.
   *
   * @throws {DoorOpeningNotFoundError} déjà ouvert, expiré ou coupé — sans dire lequel.
   */
  open(secretHash: string, at: Date): void {
    const { openedAt, revokedAt, openingExpiresAt } = this.state;
    if (openedAt !== null || revokedAt !== null || at.getTime() >= openingExpiresAt.getTime()) {
      throw new DoorOpeningNotFoundError();
    }
    this.state = { ...this.state, openedAt: at, secretHash };
  }

  /** Couper l'accès. `false` : il l'était déjà, rien ne change. */
  revoke(revokedBy: string, at: Date): boolean {
    if (this.state.revokedAt !== null) {
      return false;
    }
    this.state = { ...this.state, revokedAt: at, revokedBy };
    return true;
  }

  /** Ce que le téléphone peut faire à cet instant : rien tant qu'il n'est pas ouvert, rien une fois coupé. */
  rightsAt(at: Date): DoorRights {
    const live = this.state.openedAt !== null && this.state.revokedAt === null;
    return {
      scan: live && at.getTime() < this.state.scanUntil.getTime(),
      deposit: live && at.getTime() < this.state.depositUntil.getTime(),
    };
  }

  stateAt(at: Date): DoorAccessState {
    const { revokedAt, openedAt, openingExpiresAt, depositUntil } = this.state;
    if (revokedAt !== null) {
      return "revoked";
    }
    const end = openedAt === null ? openingExpiresAt : depositUntil;
    if (at.getTime() >= end.getTime()) {
      return "expired";
    }
    return openedAt === null ? "pending" : "opened";
  }

  snapshot(): DoorAccessSnapshot {
    return this.state;
  }
}

function doorLabel(value: string): string {
  const label = value.trim();
  if (label === "" || label.length > MAX_DOOR_LABEL) {
    throw new InvalidDoorAccessError(
      `Le nom d'une porte tient en 1 à ${String(MAX_DOOR_LABEL)} caractères : « Porte B », « Entrée artistes ».`,
    );
  }
  return label;
}
