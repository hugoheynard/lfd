import { AsyncLocalStorage } from "node:async_hooks";

/**
 * La fenêtre d'une réponse HTTP : ouverte par le middleware de requête,
 * fermée quand la réponse est partie. La génération monte à chaque validation
 * d'une transaction de la requête.
 */
export interface MemoWindow {
  open: boolean;
  generation: number;
}

const windows = new AsyncLocalStorage<MemoWindow>();

/**
 * Exécute `next` dans une fenêtre de mémoire, fermée à la fin de la réponse.
 *
 * Le contexte de requête ne suffit pas à borner la mémoire : l'outbox est
 * réveillée dans ce contexte et livre après la réponse, et la clôture
 * automatique crée son propre contexte pour toute une clôture. Seule une
 * réponse HTTP ouverte autorise la mémoire.
 */
export function runInRequestMemoWindow(
  response: { once(event: "close", listener: () => void): unknown },
  next: () => void,
): void {
  const window: MemoWindow = { open: true, generation: 0 };
  response.once("close", () => {
    window.open = false;
  });
  windows.run(window, next);
}

/**
 * Une transaction de la requête vient d'être validée : ce que la mémoire a lu
 * avant ne sert plus. Appelé par la file d'après validation.
 */
export function afterRequestCommit(): void {
  const window = windows.getStore();
  if (window !== undefined) {
    window.generation += 1;
  }
}

/** La fenêtre ouverte de la réponse courante, ou `undefined`. */
export function currentMemoWindow(): MemoWindow | undefined {
  const window = windows.getStore();
  return window?.open === true ? window : undefined;
}
