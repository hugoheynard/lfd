import {
  DEPOSIT_GRACE_MS,
  DoorAccess,
  MAX_DOOR_LABEL,
  OPENING_VALIDITY_MS,
  type DoorAccessSession,
} from "../door-access.js";
import {
  DoorEventNotOpenError,
  DoorOpeningNotFoundError,
  DoorSessionOverError,
  InvalidDoorAccessError,
} from "../door-errors.js";

const HOUR_MS = 60 * 60_000;
const NOW = new Date();
const later = (ms: number): Date => new Date(NOW.getTime() + ms);

const SESSION: DoorAccessSession = {
  legalEntityId: "le_arcs",
  eventId: "ev_1",
  sessionId: "se_1",
  status: "published",
  endsAt: later(6 * HOUR_MS),
};
const OPENING = "a".repeat(64);
const SECRET = "b".repeat(64);

function issued(session: DoorAccessSession = SESSION, label = "Porte B"): DoorAccess {
  return DoorAccess.issue({
    id: "da_1",
    session,
    label,
    createdBy: "staff_1",
    openingHash: OPENING,
    at: NOW,
  });
}

describe("DoorAccess.issue", () => {
  it("naît en attente, scanne jusqu'à la fin de la séance et dépose sept jours de plus", () => {
    const access = issued();
    const s = access.snapshot();
    expect(s).toMatchObject({
      label: "Porte B",
      openedAt: null,
      secretHash: null,
      revokedAt: null,
    });
    expect(s.openingExpiresAt).toEqual(later(OPENING_VALIDITY_MS));
    expect(s.scanUntil).toEqual(SESSION.endsAt);
    expect(s.depositUntil).toEqual(new Date(SESSION.endsAt.getTime() + DEPOSIT_GRACE_MS));
    expect(access.stateAt(NOW)).toBe("pending");
  });

  it("s'ouvre pour un événement suspendu", () => {
    expect(issued({ ...SESSION, status: "paused" }).stateAt(NOW)).toBe("pending");
  });

  it("refuse un événement ni publié ni suspendu", () => {
    expect(() => issued({ ...SESSION, status: "closed" })).toThrow(DoorEventNotOpenError);
  });

  it("refuse une séance finie, et à sa dernière milliseconde", () => {
    expect(() => issued({ ...SESSION, endsAt: NOW })).toThrow(DoorSessionOverError);
    expect(() => issued({ ...SESSION, endsAt: later(-HOUR_MS) })).toThrow(DoorSessionOverError);
  });

  it("refuse un nom vide ou trop long, et retire les blancs", () => {
    expect(() => issued(SESSION, "   ")).toThrow(InvalidDoorAccessError);
    expect(() => issued(SESSION, "x".repeat(MAX_DOOR_LABEL + 1))).toThrow(InvalidDoorAccessError);
    expect(issued(SESSION, "  Porte A ").snapshot().label).toBe("Porte A");
  });
});

describe("DoorAccess.open", () => {
  it("s'ouvre une fois, dans le quart d'heure", () => {
    const access = issued();
    access.open(SECRET, later(60_000));
    expect(access.snapshot()).toMatchObject({ openedAt: later(60_000), secretHash: SECRET });
    expect(access.stateAt(later(60_000))).toBe("opened");
    expect(() => access.open(SECRET, later(120_000))).toThrow(DoorOpeningNotFoundError);
  });

  it("refuse un code expiré, sans le dire", () => {
    const access = issued();
    expect(() => access.open(SECRET, later(OPENING_VALIDITY_MS))).toThrow(DoorOpeningNotFoundError);
    expect(access.stateAt(later(OPENING_VALIDITY_MS))).toBe("expired");
  });

  it("refuse un accès coupé avant d'être lu", () => {
    const access = issued();
    access.revoke("staff_2", NOW);
    expect(() => access.open(SECRET, later(1))).toThrow(DoorOpeningNotFoundError);
  });
});

describe("DoorAccess — droits et coupure", () => {
  const opened = (): DoorAccess => {
    const access = issued();
    access.open(SECRET, later(1));
    return access;
  };

  it("n'a aucun droit tant qu'il n'est pas ouvert", () => {
    expect(issued().rightsAt(later(1))).toEqual({ scan: false, deposit: false });
  });

  it("scanne et dépose pendant la séance, ne fait que déposer après, plus rien après le dépôt", () => {
    const access = opened();
    expect(access.rightsAt(later(HOUR_MS))).toEqual({ scan: true, deposit: true });
    expect(access.rightsAt(SESSION.endsAt)).toEqual({ scan: false, deposit: true });
    const end = access.snapshot().depositUntil;
    expect(access.rightsAt(end)).toEqual({ scan: false, deposit: false });
    expect(access.stateAt(end)).toBe("expired");
  });

  it("coupé, il n'a plus aucun droit ; le couper encore ne change rien", () => {
    const access = opened();
    expect(access.revoke("staff_2", later(2))).toBe(true);
    expect(access.rightsAt(later(3))).toEqual({ scan: false, deposit: false });
    expect(access.stateAt(later(3))).toBe("revoked");
    expect(access.revoke("staff_3", later(4))).toBe(false);
    expect(access.snapshot()).toMatchObject({ revokedAt: later(2), revokedBy: "staff_2" });
  });
});

describe("DoorAccess — les bornes, veille, jour même, lendemain", () => {
  const opened = (): DoorAccess => {
    const access = issued();
    access.open(SECRET, later(1));
    return access;
  };

  it("une séance qui finit une milliseconde après l'instant ouvre un accès", () => {
    expect(() => issued({ ...SESSION, endsAt: later(1) })).not.toThrow();
  });

  it("un nom de 60 caractères passe, même cerné de blancs ; 61 est refusé", () => {
    expect(issued(SESSION, ` ${"x".repeat(MAX_DOOR_LABEL)} `).snapshot().label).toHaveLength(
      MAX_DOOR_LABEL,
    );
    expect(() => issued(SESSION, "x".repeat(MAX_DOOR_LABEL + 1))).toThrow(InvalidDoorAccessError);
  });

  it("le code d'ouverture vaut jusqu'à la dernière milliseconde du quart d'heure, exclue", () => {
    const veille = issued();
    veille.open(SECRET, later(OPENING_VALIDITY_MS - 1));
    expect(veille.snapshot().openedAt).toEqual(later(OPENING_VALIDITY_MS - 1));
    const lendemain = issued();
    expect(() => lendemain.open(SECRET, later(OPENING_VALIDITY_MS + 1))).toThrow(
      DoorOpeningNotFoundError,
    );
    expect(issued().stateAt(later(OPENING_VALIDITY_MS - 1))).toBe("pending");
  });

  it("un code expiré refusé ne pose ni ouverture ni secret", () => {
    const access = issued();
    expect(() => access.open(SECRET, later(OPENING_VALIDITY_MS))).toThrow(DoorOpeningNotFoundError);
    expect(access.snapshot()).toMatchObject({ openedAt: null, secretHash: null });
  });

  it("scanner s'éteint à `scan_until` exclu, déposer à `deposit_until` exclu", () => {
    const access = opened();
    const { scanUntil, depositUntil } = access.snapshot();
    expect(access.rightsAt(new Date(scanUntil.getTime() - 1))).toEqual({
      scan: true,
      deposit: true,
    });
    expect(access.rightsAt(new Date(scanUntil.getTime() + 1))).toEqual({
      scan: false,
      deposit: true,
    });
    expect(access.rightsAt(new Date(depositUntil.getTime() - 1))).toEqual({
      scan: false,
      deposit: true,
    });
    expect(access.rightsAt(new Date(depositUntil.getTime() + 1))).toEqual({
      scan: false,
      deposit: false,
    });
    expect(access.stateAt(new Date(depositUntil.getTime() - 1))).toBe("opened");
  });

  it("couper un accès jamais ouvert le rend non ouvrable, même dans le quart d'heure", () => {
    const access = issued();
    expect(access.revoke("staff_2", later(1))).toBe(true);
    expect(access.stateAt(later(2))).toBe("revoked");
    expect(() => access.open(SECRET, later(2))).toThrow(DoorOpeningNotFoundError);
  });

  it("relire un accès gardé revalide le nom", () => {
    const stored = issued().snapshot();
    expect(() => DoorAccess.restore({ ...stored, label: "   " })).toThrow(InvalidDoorAccessError);
  });
});
