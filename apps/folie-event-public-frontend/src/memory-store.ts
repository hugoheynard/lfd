import type { EdgeStore } from './kept-reading';

/** Le cache du bord, en mémoire, pour les tests. */
export class MemoryStore implements EdgeStore {
  writes = 0;
  private readonly kept = new Map<string, Response>();

  match(key: RequestInfo | URL): Promise<Response | undefined> {
    return Promise.resolve(this.kept.get(String(key))?.clone());
  }

  put(key: RequestInfo | URL, response: Response): Promise<void> {
    this.writes += 1;
    this.kept.set(String(key), response);
    return Promise.resolve();
  }

  delete(key: RequestInfo | URL): Promise<boolean> {
    return Promise.resolve(this.kept.delete(String(key)));
  }
}
