import { Logger } from "@nestjs/common";

import type { CacheOutcomeRecorder } from "../metrics/cache-outcome-recorder.js";
import type { WallClock } from "../time/wall-clock.js";
import type { FeedTimers, ListenConnection, ListenConnections } from "./listen-connection.js";
import { StampFeed } from "./stamp-feed.js";

/** Le canal sur lequel `bump_cache_stamp` émet `sujet:valeur`. */
export const STAMP_CHANNEL = "cache_stamps";
/** Un battement toutes les 10 s, sur la connexion d'écoute. */
export const HEARTBEAT_EVERY_MS = 10_000;
/** Un battement sans réponse au-delà de 2 s rend l'écoute douteuse. */
export const HEARTBEAT_TIMEOUT_MS = 2_000;
/**
 * « Saine » : un battement réussi il y a moins de 10 s, plus le délai d'un
 * battement (2 s) et une demi-seconde de jeu — sans quoi l'écoute clignoterait
 * entre deux battements ponctuels mais lents.
 */
export const HEALTHY_WINDOW_MS = HEARTBEAT_EVERY_MS + HEARTBEAT_TIMEOUT_MS + 500;
/** Délai de reconnexion : 1 s, doublé à chaque échec, plafonné à 30 s. */
export const RECONNECT_FIRST_MS = 1_000;
export const RECONNECT_MAX_MS = 30_000;
/** Après le démarrage, le délai au-delà duquel une écoute pas encore saine se signale. */
export const STARTUP_ALERT_AFTER_MS = 30_000;

/** La relecture complète des estampilles, sur la connexion d'écoute. */
const READ_ALL_STAMPS = `SELECT "subject", "value"::text AS "value" FROM "public"."cache_stamps" WHERE "scope" = ''`;

/** Le nom des issues de l'écoute sur l'onglet Cache de la Santé. */
export const STAMP_FEED_OUTCOMES = "stamp-feed";

/** `live` : on applique ; `flushing` : on jette (déjà lu par la relecture) ; `syncing` : on note à part. */
type Phase = "live" | "flushing" | "syncing";

/** Ce que l'écoute emploie. */
export interface StampListenerDependencies {
  readonly connections: ListenConnections;
  readonly timers: FeedTimers;
  readonly wallClock: WallClock;
  readonly outcomes: CacheOutcomeRecorder;
}

/**
 * L'état de l'écoute : `healthy` (saine), `doubtful` (en route, coupée ou
 * battement manqué), `off` (éteinte : aucune adresse d'écoute posée).
 */
export type StampFeedState = "healthy" | "doubtful" | "off";

/** L'état de l'écoute, pour la Santé. */
export interface StampFeedStatus {
  readonly state: StampFeedState;
  /** Depuis quand l'écoute est dans cet état ; `null` si elle n'a jamais démarré. */
  readonly since: Date | null;
  readonly reconnections: number;
}

/**
 * **L'écoute des estampilles** (plan
 * `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`, § 2).
 *
 * - Ordre de (re)connexion : `LISTEN`, puis relecture de toutes les
 *   estampilles, puis seulement « saine ». Dans l'autre ordre, une
 *   notification émise entre la relecture et le `LISTEN` serait perdue.
 *   Une notification reçue PENDANT la relecture est notée à part et
 *   appliquée par-dessus ce que la relecture rend.
 * - Une estampille connue ne fait que monter, comparée en `BigInt` : en
 *   chaîne, `"9" > "10"`, et l'écoute cesserait de voir une révocation.
 * - Battement `SELECT 1` sur la connexion d'écoute : une connexion à moitié
 *   ouverte ne lève rien, seul un aller-retour la démasque.
 * - Erreur, fermeture, battement manqué : douteuse, reconnexion de 1 s à 30 s.
 * - Le démarrage de l'API n'attend jamais l'écoute.
 */
export class StampListener extends StampFeed {
  private readonly logger = new Logger("StampFeed");
  private known = new Map<string, bigint>();
  private pending = new Map<string, bigint>();
  private phase: Phase = "live";
  private connection: ListenConnection | null = null;
  private lastBeatMs: number | null = null;
  private stateSince: Date | null = null;
  private off = false;
  private generation = 0;
  private attempts = 0;
  private reconnections = 0;
  private stopped = false;
  private cancelTimer: (() => void) | null = null;

  constructor(private readonly dependencies: StampListenerDependencies) {
    super();
  }

  latest(subject: string): string | null {
    if (!this.healthy()) {
      return null;
    }
    return this.known.get(subject)?.toString() ?? null;
  }

  /** Démarre l'écoute sans l'attendre ; signale une écoute pas saine après le démarrage. */
  start(): void {
    this.stateSince = this.dependencies.wallClock.elapsedNow();
    if (!this.dependencies.connections.configured()) {
      this.off = true;
      this.dependencies.outcomes.record(STAMP_FEED_OUTCOMES, "off");
      this.logger.warn(
        "DATABASE_LFD_LISTEN_URL n'est pas posée : l'écoute des estampilles est éteinte, et les " +
          "sujets poussés (droits du staff) relisent leur estampille à chaque requête.",
      );
      return;
    }
    void this.connect();
    this.dependencies.timers.after(STARTUP_ALERT_AFTER_MS, () => {
      if (!this.stopped && !this.healthy()) {
        this.logger.warn(
          "L'écoute des estampilles (LISTEN cache_stamps) n'est pas saine après le démarrage : " +
            "les sujets poussés relisent leur estampille à chaque requête. Vérifier que le " +
            "serveur direct de la base est joignable (onglet Cache de la Santé).",
        );
      }
    });
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.generation += 1;
    this.cancelTimer?.();
    this.cancelTimer = null;
    const connection = this.connection;
    this.connection = null;
    await connection?.close();
  }

  async forget(): Promise<void> {
    this.known = new Map();
    const connection = this.connection;
    if (connection === null) {
      return;
    }
    try {
      await this.resync(connection);
    } catch (cause: unknown) {
      this.lose(connection, cause);
    }
  }

  status(): StampFeedStatus {
    const state: StampFeedState = this.off ? "off" : this.healthy() ? "healthy" : "doubtful";
    return { state, since: this.stateSince, reconnections: this.reconnections };
  }

  private healthy(): boolean {
    return (
      this.connection !== null &&
      this.phase === "live" &&
      this.lastBeatMs !== null &&
      this.nowMs() - this.lastBeatMs < HEALTHY_WINDOW_MS
    );
  }

  private async connect(): Promise<void> {
    const generation = ++this.generation;
    let connection: ListenConnection | null = null;
    try {
      connection = await this.dependencies.connections.open();
      if (this.stopped || generation !== this.generation) {
        await connection.close();
        return;
      }
      this.listenOn(connection, generation);
      await connection.query(`LISTEN ${STAMP_CHANNEL}`, HEARTBEAT_TIMEOUT_MS);
      await this.resync(connection);
      this.markHealthy();
      this.scheduleBeat(connection, generation);
    } catch (cause: unknown) {
      this.lose(connection, cause);
    }
  }

  private listenOn(connection: ListenConnection, generation: number): void {
    this.connection = connection;
    connection.onNotification((payload) => {
      if (generation === this.generation) {
        this.receive(payload);
      }
    });
    connection.onLost((cause) => {
      if (generation === this.generation) {
        this.lose(connection, cause);
      }
    });
  }

  /**
   * Relit toutes les estampilles. D'abord un aller-retour qui vide ce que la
   * connexion avait déjà reçu (tout est validé avant, donc dans la relecture),
   * puis la relecture, pendant laquelle une notification est notée à part.
   */
  private async resync(connection: ListenConnection): Promise<void> {
    this.phase = "flushing";
    await connection.query("SELECT 1", HEARTBEAT_TIMEOUT_MS);
    this.phase = "syncing";
    this.pending = new Map();
    const rows = await connection.query<{ subject: string; value: string }>(
      READ_ALL_STAMPS,
      HEARTBEAT_TIMEOUT_MS,
    );
    const next = new Map(rows.map((row) => [row.subject, BigInt(row.value)]));
    for (const [subject, value] of this.pending) {
      raise(next, subject, value);
    }
    this.known = next;
    this.pending = new Map();
    this.phase = "live";
  }

  private receive(payload: string): void {
    const parsed = parsePayload(payload);
    if (parsed === null) {
      this.logger.warn(`Notification d'estampille illisible ignorée : « ${payload} ».`);
      return;
    }
    if (this.phase === "syncing") {
      raise(this.pending, parsed.subject, parsed.value);
    } else if (this.phase === "live") {
      raise(this.known, parsed.subject, parsed.value);
    }
  }

  private markHealthy(): void {
    this.attempts = 0;
    this.lastBeatMs = this.nowMs();
    this.stateSince = this.dependencies.wallClock.elapsedNow();
    this.dependencies.outcomes.record(STAMP_FEED_OUTCOMES, "connected");
  }

  private scheduleBeat(connection: ListenConnection, generation: number): void {
    this.cancelTimer = this.dependencies.timers.after(HEARTBEAT_EVERY_MS, () => {
      void this.beat(connection, generation);
    });
  }

  private async beat(connection: ListenConnection, generation: number): Promise<void> {
    if (generation !== this.generation) {
      return;
    }
    try {
      await connection.query("SELECT 1", HEARTBEAT_TIMEOUT_MS);
    } catch (cause: unknown) {
      this.dependencies.outcomes.record(STAMP_FEED_OUTCOMES, "heartbeat-missed");
      if (generation === this.generation) {
        this.lose(connection, cause);
      }
      return;
    }
    if (generation === this.generation) {
      this.lastBeatMs = this.nowMs();
      this.dependencies.outcomes.record(STAMP_FEED_OUTCOMES, "heartbeat");
      this.scheduleBeat(connection, generation);
    }
  }

  /** Douteuse : on ferme, on oublie le battement, on retente plus tard. */
  private lose(connection: ListenConnection | null, cause: unknown): void {
    this.generation += 1;
    this.connection = null;
    this.lastBeatMs = null;
    this.stateSince = this.dependencies.wallClock.elapsedNow();
    this.phase = "live";
    this.cancelTimer?.();
    this.cancelTimer = null;
    void connection?.close();
    if (this.stopped) {
      return;
    }
    const delay = Math.min(RECONNECT_FIRST_MS * 2 ** this.attempts, RECONNECT_MAX_MS);
    this.attempts += 1;
    this.reconnections += 1;
    this.dependencies.outcomes.record(STAMP_FEED_OUTCOMES, "lost");
    this.logger.warn(
      `Écoute des estampilles douteuse (${describe(cause)}) : relecture par requête, ` +
        `reconnexion dans ${delay} ms.`,
    );
    this.cancelTimer = this.dependencies.timers.after(delay, () => {
      void this.connect();
    });
  }

  private nowMs(): number {
    return this.dependencies.wallClock.elapsedNow().getTime();
  }
}

/** Ne garde `value` que si elle dépasse l'estampille connue — en `BigInt`. */
function raise(map: Map<string, bigint>, subject: string, value: bigint): void {
  const current = map.get(subject);
  if (current === undefined || value > current) {
    map.set(subject, value);
  }
}

/** `sujet:valeur` → la paire, ou `null` si la charge n'a pas cette forme. */
export function parsePayload(payload: string): { subject: string; value: bigint } | null {
  const at = payload.lastIndexOf(":");
  const digits = payload.slice(at + 1);
  if (at <= 0 || !/^\d+$/u.test(digits)) {
    return null;
  }
  return { subject: payload.slice(0, at), value: BigInt(digits) };
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
