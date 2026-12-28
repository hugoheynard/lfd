import { DoorSessions, type DoorSession } from "../../../../programme/channels/index.js";
import type { DoorAccess } from "../../domain/door-access.js";
import { DoorAccessReader } from "../../domain/ports/door-access.reader.js";
import { DoorAccessRepository } from "../../domain/ports/door-access.repository.js";
import { DoorSecrets } from "../../domain/ports/door-secrets.js";

/** Les doubles de la porte, écrits à la main sur les ports. */

const HOUR_MS = 60 * 60_000;
export const NOW = new Date();

export function doorSession(over: Partial<DoorSession> = {}): DoorSession {
  return {
    sessionId: "s1",
    eventId: "e1",
    legalEntityId: "arcs",
    title: { fr: "Années 80" },
    status: "published",
    doorsAt: new Date(NOW.getTime() + HOUR_MS),
    startsAt: new Date(NOW.getTime() + 2 * HOUR_MS),
    endsAt: new Date(NOW.getTime() + 6 * HOUR_MS),
    maxAttendance: 800,
    ...over,
  };
}

/** Une séance seule, derrière le mur des sociétés données. */
export class Sessions extends DoorSessions {
  constructor(private readonly session: DoorSession = doorSession()) {
    super();
  }
  of(sessionId: string, legalEntityIds: readonly string[]): Promise<DoorSession | null> {
    const { session } = this;
    const visible =
      session.sessionId === sessionId && legalEntityIds.includes(session.legalEntityId);
    return Promise.resolve(visible ? session : null);
  }
}

/** Des secrets prévisibles : `code-1`, `secret-1`… et une empreinte qui se lit. */
export class Secrets extends DoorSecrets {
  private drawn = 0;
  openingCode(): string {
    this.drawn += 1;
    return `code-${String(this.drawn)}`;
  }
  deviceSecret(): string {
    this.drawn += 1;
    return `secret-${String(this.drawn)}`;
  }
  fingerprint(value: string): string {
    return `#${value}`;
  }
  matches(value: string, fingerprint: string): boolean {
    return this.fingerprint(value) === fingerprint;
  }
}

/** Les accès en mémoire ; les écritures conditionnelles redisent la condition de la base. */
export class Accesses extends DoorAccessRepository {
  readonly rows = new Map<string, DoorAccess>();
  /** Ce que la « base » tient : l'agrégat écrit, pas celui qu'un appelant mute. */
  private readonly stored = new Map<string, ReturnType<DoorAccess["snapshot"]>>();

  add(access: DoorAccess): Promise<void> {
    this.rows.set(access.id, access);
    this.stored.set(access.id, access.snapshot());
    return Promise.resolve();
  }
  load(id: string, legalEntityIds: readonly string[]): Promise<DoorAccess | null> {
    const row = this.rows.get(id);
    return Promise.resolve(
      row !== undefined && legalEntityIds.includes(row.snapshot().legalEntityId) ? row : null,
    );
  }
  loadByOpening(openingHash: string): Promise<DoorAccess | null> {
    const found = [...this.rows.values()].find((a) => a.snapshot().openingHash === openingHash);
    return Promise.resolve(found ?? null);
  }
  saveOpening(access: DoorAccess): Promise<boolean> {
    const stored = this.stored.get(access.id);
    const next = access.snapshot();
    if (stored === undefined || stored.openedAt !== null || stored.revokedAt !== null) {
      return Promise.resolve(false);
    }
    this.stored.set(access.id, next);
    return Promise.resolve(true);
  }
  saveRevocation(access: DoorAccess): Promise<boolean> {
    const stored = this.stored.get(access.id);
    if (stored === undefined || stored.revokedAt !== null) {
      return Promise.resolve(false);
    }
    this.stored.set(access.id, access.snapshot());
    return Promise.resolve(true);
  }
  storedOf(id: string): ReturnType<DoorAccess["snapshot"]> | undefined {
    return this.stored.get(id);
  }
}

/** La lecture, sur les mêmes lignes que l'écriture. */
export class Reader extends DoorAccessReader {
  constructor(private readonly accesses: Accesses) {
    super();
  }
  listOf(sessionId: string, legalEntityId: string): Promise<readonly DoorAccess[]> {
    return Promise.resolve(
      [...this.accesses.rows.values()].filter((a) => {
        const s = a.snapshot();
        return s.sessionId === sessionId && s.legalEntityId === legalEntityId;
      }),
    );
  }
  byId(id: string): Promise<DoorAccess | null> {
    return Promise.resolve(this.accesses.rows.get(id) ?? null);
  }
}
