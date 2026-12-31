import { SOURCE_LOCALE } from "@lfd/pim-contracts";

import type {
  ProductEditorialView,
  ProductMediaRecord,
} from "../../../catalogue/product/domain/ports/editorial-reader.js";
import type { ProductRecord } from "../../../catalogue/product/domain/ports/product.repository.js";
import type { VariantWithOwnVisuals } from "../../../catalogue/product/domain/ports/variant-visuals.reader.js";
import { visualsSeenByVariant } from "../../../catalogue/product/domain/services/variant-visuals.js";
import { syncMediaOf } from "../../../catalogue/product/domain/services/sync-media.js";

import { translationsOf } from "./translations.js";
import type { Showcase } from "./projection.js";

/**
 * Les **rôles** qu'une vitrine montre — et il y en a DEUX depuis le 2026-09-23.
 *
 * Une boutique affiche une pièce par référence, et le référentiel dit laquelle.
 * Prendre le premier visuel quel qu'il soit ferait dépendre la vitrine de
 * l'ordre de saisie — une photo d'ambiance ajoutée en tête remplacerait le
 * packshot sans que personne ne l'ait décidé.
 *
 * 🔴 `thumbnail` ne traversait pas, et c'était un trou visible depuis
 * l'écran : on pouvait choisir « vignette de rayon (4/3) » et **rien ne se
 * passait**, même après un push. Un écran qui offre un geste sans effet
 * apprend à se méfier de lui.
 *
 * ⚠️ `lifestyle` et `print` restent chez l'émetteur : aucun écran du récepteur
 * ne les demande, et les faire voyager lui donnerait des champs à tenir à jour
 * sans lecteur.
 */
const SHOWCASE_ROLE = "hero";
const THUMBNAIL_ROLE = "thumbnail";

/**
 * Ce que chaque fiche montrera, réduit à une ligne et une pièce.
 *
 * Fabriqué ici plutôt que dans la projection, qui est pure et qui n'a pas à
 * savoir qu'un éditorial porte sept lignes ni qu'un produit porte cinq rôles de
 * visuel. Elle reçoit ce qui traverse ; le tri est un fait de canal.
 *
 * Une fiche absente de la carte n'est pas une erreur : c'est le cas courant
 * d'un produit sans éditorial ni photo, et le fil le transporte en `null`.
 */
export function showcaseOf(
  products: readonly ProductRecord[],
  notes: ReadonlyMap<string, ProductEditorialView>,
  medias: ReadonlyMap<string, readonly ProductMediaRecord[]>,
): ReadonlyMap<string, Showcase> {
  const showcase = new Map<string, Showcase>();
  for (const product of products) {
    const editorial = notes.get(product.id);
    const note = editorial?.descriptionShort ?? null;
    const description = editorial?.descriptionLong ?? null;
    showcase.set(product.id, {
      note: note?.[SOURCE_LOCALE] ?? null,
      noteTranslations: translationsOf(note),
      description: description?.[SOURCE_LOCALE] ?? null,
      descriptionTranslations: translationsOf(description),
      image: syncMediaOf(medias.get(product.id) ?? [], SHOWCASE_ROLE),
      thumbnail: syncMediaOf(medias.get(product.id) ?? [], THUMBNAIL_ROLE),
    });
  }
  return showcase;
}

/** Les photos qu'une déclinaison montre, quand elle a les siennes. */
export type VariantShowcase = Pick<Showcase, "image" | "thumbnail">;

/**
 * Les photos de chaque déclinaison qui a les siennes, par identifiant et déjà
 * résolues. Une déclinaison qui suit sa fiche est absente : l'en-tête le dit.
 */
export function variantShowcasesOf(
  medias: ReadonlyMap<string, readonly ProductMediaRecord[]>,
  own: readonly VariantWithOwnVisuals[],
): ReadonlyMap<string, VariantShowcase> {
  return new Map(
    own.map(({ productId, variantId, visuals }) => {
      const seen = visualsSeenByVariant(medias.get(productId) ?? [], visuals);
      return [
        variantId,
        { image: syncMediaOf(seen, SHOWCASE_ROLE), thumbnail: syncMediaOf(seen, THUMBNAIL_ROLE) },
      ];
    }),
  );
}
