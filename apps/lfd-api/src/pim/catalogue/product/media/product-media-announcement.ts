import type { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import type { UuidGenerator } from "../../../../platform/id/uuid-generator.js";
import type { EditorialReader } from "../domain/ports/editorial-reader.js";
import type { VariantVisualsReader } from "../domain/ports/variant-visuals.reader.js";
import { visualsSeenByVariant } from "../domain/services/variant-visuals.js";
import { ProductMediaChangedFact } from "./product-media-changed.fact.js";
import { syncMediaOf } from "../domain/services/sync-media.js";

/**
 * Le rôle que la vitrine montre en ouverture, et celui qu'elle montre en rayon.
 *
 * ⚠️ Les mêmes que `channels/b2b-platform/products/showcase.ts`, et c'est une
 * duplication qu'il faut voir : deux endroits décident ce qui traverse, l'un
 * pour le push, l'autre pour la projection. **Ils doivent dire la même chose**,
 * sinon un push et une projection écriraient deux visuels différents sur la
 * même fiche — et seul un aller-retour entre les deux le dirait.
 */
export const MAIN_ROLE = "hero";
export const THUMBNAIL_ROLE = "thumbnail";

/** Les rôles qui traversent vers la vitrine — les seuls qu'une annonce décrit. */
export const SHOWCASED_ROLES: readonly string[] = [MAIN_ROLE, THUMBNAIL_ROLE];

/** Ce qu'une annonce consomme : la lecture des visuels, la boîte d'envoi, les gestes. */
export interface ProductMediaAnnouncer {
  readonly readers: EditorialReader;
  readonly variants: VariantVisualsReader;
  readonly durable: DurablePublisher;
  readonly ids: UuidGenerator;
}

/**
 * **Annonce les visuels d'une fiche** au catalogue marchand, par un fait
 * durable écrit dans la transaction ambiante.
 *
 * Partagée par deux cas, et c'est la raison de ce fichier : l'enregistrement
 * de la section des visuels (`set-product-media.ts`), et l'abonné qui
 * republie quand la médiathèque redécrit une image portée
 * (`on-media-asset-described.ts`, L4). Deux compositions finiraient par
 * diverger sur le détail qui compte — l'alternative aplatie, le point focal.
 *
 * Relue plutôt qu'assemblée : la fiche ne porte que le rôle et l'URL ;
 * l'alternative, les dimensions et le point focal vivent à la médiathèque.
 * Chaque annonce tire son propre geste (UUID v7) : la projection n'écrit que
 * si le geste est plus récent que celui déjà posé.
 *
 * Les déclinaisons qui ont leurs photos voyagent à part, déjà résolues : sans
 * elles, réenregistrer la fiche les écraserait en boutique.
 */
export async function announceProductMedia(
  announcer: ProductMediaAnnouncer,
  productId: string,
): Promise<void> {
  const media = await announcer.readers.mediaOf(productId);
  const own = await announcer.variants.ofProducts([productId]);
  const fact = new ProductMediaChangedFact(
    productId,
    announcer.ids.next(),
    syncMediaOf(media, MAIN_ROLE),
    syncMediaOf(media, THUMBNAIL_ROLE),
    own.map(({ sku, visuals }) => {
      const seen = visualsSeenByVariant(media, visuals);
      return {
        sku,
        image: syncMediaOf(seen, MAIN_ROLE),
        thumbnail: syncMediaOf(seen, THUMBNAIL_ROLE),
      };
    }),
  );
  await announcer.durable.publish(fact.durableFact());
}
