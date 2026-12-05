import { TechnicalError } from "../../shared/errors/app-error.js";
import { FeedTimers, ListenConnections, type ListenConnection } from "../listen-connection.js";

/** Une requête en attente sur la connexion doublée, que le test résout à la main. */
export interface HeldQuery {
  readonly sql: string;
  resolve(rows: readonly object[]): void;
  reject(cause: unknown): void;
}

/** La coupure qu'un test provoque. */
export class SimulatedLossError extends TechnicalError {
  constructor(what: string) {
    super("SIMULATED_LOSS", `coupure simulée : ${what}`);
  }
}

/**
 * Une connexion d'écoute doublée. Les requêtes restent en attente
 * (`held`) jusqu'à ce que le test les résolve — sauf celles que `autoAnswer`
 * sait déjà rendre.
 */
export class HeldListenConnection implements ListenConnection {
  readonly log: string[] = [];
  readonly held: HeldQuery[] = [];
  closed = false;
  /** Réponses immédiates par SQL ; absent = la requête attend le test. */
  readonly autoAnswer = new Map<string, readonly object[]>();
  private notify: (payload: string) => void = () => undefined;
  private lost: (cause: unknown) => void = () => undefined;

  onNotification(listener: (payload: string) => void): void {
    this.notify = listener;
  }

  onLost(listener: (cause: unknown) => void): void {
    this.lost = listener;
  }

  query<Row extends object>(sql: string): Promise<readonly Row[]> {
    this.log.push(sql);
    const auto = this.autoAnswer.get(sql);
    if (auto !== undefined) {
      return Promise.resolve(auto.filter((row): row is Row => typeof row === "object"));
    }
    return new Promise<readonly Row[]>((resolve, reject) => {
      this.held.push({
        sql,
        resolve: (rows) => resolve(rows.filter((row): row is Row => typeof row === "object")),
        reject,
      });
    });
  }

  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }

  /** Une notification reçue de la base. */
  emit(payload: string): void {
    this.notify(payload);
  }

  /** Une erreur de socket. */
  drop(): void {
    this.lost(new SimulatedLossError("socket"));
  }

  /** Résout la plus ancienne requête en attente dont le SQL contient `fragment`. */
  answer(fragment: string, rows: readonly object[] = []): void {
    const index = this.held.findIndex((query) => query.sql.includes(fragment));
    const query = this.held[index];
    if (query === undefined) {
      throw new SimulatedLossError(`aucune requête en attente pour « ${fragment} »`);
    }
    this.held.splice(index, 1);
    query.resolve(rows);
  }

  /** Rejette la plus ancienne requête en attente dont le SQL contient `fragment`. */
  fail(fragment: string): void {
    const index = this.held.findIndex((query) => query.sql.includes(fragment));
    const query = this.held[index];
    if (query === undefined) {
      throw new SimulatedLossError(`aucune requête en attente pour « ${fragment} »`);
    }
    this.held.splice(index, 1);
    query.reject(new SimulatedLossError(`délai dépassé sur « ${fragment} »`));
  }
}

/** Ouvre les connexions doublées dans l'ordre ; `refuse` fait échouer l'ouverture suivante. */
export class ScriptedListenConnections extends ListenConnections {
  readonly opened: HeldListenConnection[] = [];
  refuse = 0;
  isConfigured = true;

  configured(): boolean {
    return this.isConfigured;
  }

  open(): Promise<ListenConnection> {
    if (this.refuse > 0) {
      this.refuse -= 1;
      return Promise.reject(new SimulatedLossError("serveur injoignable"));
    }
    const connection = new HeldListenConnection();
    connection.autoAnswer.set("LISTEN cache_stamps", []);
    connection.autoAnswer.set("SELECT 1", []);
    this.opened.push(connection);
    return Promise.resolve(connection);
  }

  last(): HeldListenConnection {
    const connection = this.opened.at(-1);
    if (connection === undefined) {
      throw new SimulatedLossError("aucune connexion ouverte");
    }
    return connection;
  }
}

/** Les minuteries déclenchées à la main par le test. */
export class ManualFeedTimers extends FeedTimers {
  readonly scheduled: { readonly ms: number; readonly run: () => void; cancelled: boolean }[] = [];

  after(ms: number, run: () => void): () => void {
    const entry = { ms, run, cancelled: false };
    this.scheduled.push(entry);
    return () => {
      entry.cancelled = true;
    };
  }

  /** Les délais encore armés. */
  pending(): readonly number[] {
    return this.scheduled.filter((entry) => !entry.cancelled).map((entry) => entry.ms);
  }

  /** Déclenche (une fois) les minuteries armées de ce délai. */
  fire(ms: number): void {
    for (const entry of this.scheduled.filter((one) => !one.cancelled && one.ms === ms)) {
      entry.cancelled = true;
      entry.run();
    }
  }
}

/** Laisse passer les continuations en attente. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await Promise.resolve();
  }
}
