import type { LegalTextRef } from "../../channels/legal-text-ref.js";
import type { LegalText } from "./legal-text.js";

export abstract class LegalTextRepository {
  /** Verrouillé jusqu'à la fin du geste ; jamais écrit, il se rend vierge. */
  abstract load(ref: LegalTextRef): Promise<LegalText>;

  /** Le brouillon, et la version née de ce geste. */
  abstract save(text: LegalText): Promise<void>;
}
