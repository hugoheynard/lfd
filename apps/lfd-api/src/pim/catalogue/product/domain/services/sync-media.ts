import type { SyncMedia } from "@lfd/catalog-sync";

import { SOURCE_LOCALE } from "../../../shared/domain/value-objects/localized-text.js";
import type { ProductMediaRecord } from "../ports/editorial-reader.js";

/**
 * Le visuel d'un rôle, à la forme du fil, ou `null`.
 *
 * L'alternative est aplatie en langue SOURCE : une vitrine publique ne négocie
 * pas la langue. **Aucun repli d'un rôle sur l'autre** : l'émetteur dit ce que
 * la fiche porte, le récepteur décide ce qu'il montre quand un rôle manque.
 *
 * Partagé par les deux faits qui portent des photos : ils écrivent les mêmes
 * colonnes en boutique, et doivent dire la même chose.
 */
export function syncMediaOf(media: readonly ProductMediaRecord[], role: string): SyncMedia | null {
  const found = media.find((item) => item.role === role);
  return found === undefined
    ? null
    : {
        url: found.url,
        alt: found.alt[SOURCE_LOCALE] ?? "",
        width: found.width,
        height: found.height,
        focal: found.focal,
      };
}
