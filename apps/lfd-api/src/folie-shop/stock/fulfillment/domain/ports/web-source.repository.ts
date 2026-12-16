import type { WebSource } from "../entities/web-source.js";

/** Le port d'écriture du réglage d'une boutique. */
export abstract class WebSourceRepository {
  /** Sans réglage écrit, une boutique fermée. */
  abstract load(locationId: string): Promise<WebSource>;

  abstract save(source: WebSource): Promise<void>;
}
