/**
 * Une connexion d'écoute : ce que {@link StampListener} demande à la base,
 * sans rien savoir du pilote. L'adaptateur `pg` vit dans `pg-stamp-feed.ts`,
 * seul fichier admis à construire un client `pg` (porte `database-clients`).
 */
export interface ListenConnection {
  /** Chaque charge reçue sur le canal écouté. */
  onNotification(listener: (payload: string) => void): void;
  /** Une erreur ou une fermeture : la connexion ne sert plus. */
  onLost(listener: (cause: unknown) => void): void;
  /** Une requête sur CETTE connexion, refusée au-delà de `timeoutMs`. */
  query<Row extends object>(sql: string, timeoutMs: number): Promise<readonly Row[]>;
  /** Ferme la connexion ; ne lève pas. */
  close(): Promise<void>;
}

/** Ouvre une connexion d'écoute neuve (une par tentative). */
export abstract class ListenConnections {
  /** Faux quand aucune adresse d'écoute n'est posée : l'écoute reste éteinte. */
  abstract configured(): boolean;
  abstract open(): Promise<ListenConnection>;
}

/** Les minuteries de l'écoute : un port, pour que les tests avancent le temps à la main. */
export abstract class FeedTimers {
  /** Lance `run` dans `ms` ; rend de quoi l'annuler. */
  abstract after(ms: number, run: () => void): () => void;
}
