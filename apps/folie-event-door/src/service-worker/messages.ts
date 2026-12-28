/** Ce que le service worker répond à la page. */
export interface WorkerStatus {
  /** Tous les fichiers de la version servie sont gardés : l'application s'ouvre sans réseau. */
  readonly complete: boolean;
  /** Une autre version, complète, attend d'être choisie. */
  readonly updateReady: boolean;
}
