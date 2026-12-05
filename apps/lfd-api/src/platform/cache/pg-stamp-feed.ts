import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { Client } from "pg";

import { AppConfig } from "../config/app-config.js";
import { assertOutsideTransaction } from "../database/outside-transaction.js";
import { CacheOutcomeRecorder } from "../metrics/cache-outcome-recorder.js";
import { TechnicalError } from "../shared/errors/app-error.js";
import { WallClock } from "../time/wall-clock.js";
import { FeedTimers, ListenConnections, type ListenConnection } from "./listen-connection.js";
import { StampListener } from "./stamp-listener.js";

/** Une requête de l'écoute restée sans réponse au-delà de son délai. */
export class ListenQueryTimeoutError extends TechnicalError {
  constructor(timeoutMs: number) {
    super(
      "STAMP_LISTEN_TIMEOUT",
      `La connexion d'écoute des estampilles n'a pas répondu en ${timeoutMs} ms : ` +
        "elle est tenue pour coupée et sera rouverte.",
    );
  }
}

/** La connexion d'écoute s'est fermée (serveur redémarré, réseau coupé). */
export class ListenConnectionClosedError extends TechnicalError {
  constructor() {
    super(
      "STAMP_LISTEN_CLOSED",
      "La connexion d'écoute des estampilles s'est fermée : elle sera rouverte.",
    );
  }
}

/** Aucune adresse d'écoute : `open` ne devrait pas avoir été appelé. */
export class ListenUrlMissingError extends TechnicalError {
  constructor() {
    super(
      "STAMP_LISTEN_URL_MISSING",
      "DATABASE_LFD_LISTEN_URL n'est pas posée : l'écoute des estampilles reste éteinte.",
    );
  }
}

/** Une connexion `pg` directe, hors du pool Prisma. */
class PgListenConnection implements ListenConnection {
  constructor(private readonly client: Client) {}

  onNotification(listener: (payload: string) => void): void {
    this.client.on("notification", (message) => {
      if (message.payload !== undefined) {
        listener(message.payload);
      }
    });
  }

  onLost(listener: (cause: unknown) => void): void {
    this.client.on("error", (error) => listener(error));
    this.client.on("end", () => listener(new ListenConnectionClosedError()));
  }

  async query<Row extends object>(sql: string, timeoutMs: number): Promise<readonly Row[]> {
    assertOutsideTransaction("pg.listen.query");
    let cancel: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      cancel = setTimeout(() => reject(new ListenQueryTimeoutError(timeoutMs)), timeoutMs);
      cancel.unref();
    });
    try {
      const result = await Promise.race([this.client.query<Row>(sql), timeout]);
      return result.rows;
    } finally {
      clearTimeout(cancel);
    }
  }

  async close(): Promise<void> {
    try {
      await this.client.end();
    } catch {
      // Déjà fermée ou coupée : il n'y a rien de plus à rendre.
    }
  }
}

/** Ouvre la connexion d'écoute sur `DATABASE_LFD_LISTEN_URL`. */
@Injectable()
export class PgListenConnections extends ListenConnections {
  constructor(private readonly config: AppConfig) {
    super();
  }

  configured(): boolean {
    return this.config.stampListenUrl() !== null;
  }

  async open(): Promise<ListenConnection> {
    assertOutsideTransaction("pg.listen.connect");
    const url = this.config.stampListenUrl();
    if (url === null) {
      throw new ListenUrlMissingError();
    }
    const client = new Client({ connectionString: url });
    // Sans écouteur, une erreur de socket ferait tomber le processus avant
    // que l'écoute ne pose le sien.
    client.on("error", () => undefined);
    await client.connect();
    return new PgListenConnection(client);
  }
}

/** Les minuteries du processus, détachées : l'écoute ne retient jamais l'arrêt. */
@Injectable()
export class SystemFeedTimers extends FeedTimers {
  after(ms: number, run: () => void): () => void {
    const timer = setTimeout(run, ms);
    timer.unref();
    return () => clearTimeout(timer);
  }
}

/**
 * Le {@link StampFeed} de l'application : l'écoute, démarrée sans être
 * attendue à l'initialisation du module, arrêtée à sa destruction.
 */
@Injectable()
export class PgStampFeed extends StampListener implements OnModuleInit, OnModuleDestroy {
  constructor(
    connections: ListenConnections,
    timers: FeedTimers,
    wallClock: WallClock,
    outcomes: CacheOutcomeRecorder,
  ) {
    super({ connections, timers, wallClock, outcomes });
  }

  onModuleInit(): void {
    this.start();
  }

  onModuleDestroy(): Promise<void> {
    return this.stop();
  }
}
