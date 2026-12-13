import { ProductSlugTakenError } from "../errors/publication-errors.js";
import type { ProductStatus } from "../entities/product-snapshot.js";

/** Ce qu'il faut savoir du produit qui tient — ou a tenu — une adresse. */
export interface ProductSlugHolder {
  readonly productId: string;
  readonly name: string;
  readonly status: ProductStatus;
  /** Son adresse courante ; `null` ne se voit pas quand il en a tenu une, sauf corruption. */
  readonly currentSlug: string | null;
  /** `true` si l'adresse demandée est sa courante, `false` pour une ancienne qui redirige. */
  readonly current: boolean;
}

/**
 * Refuse une adresse tenue par un AUTRE produit, courante ou ancienne, même
 * supprimé (`plan-catalogue.md`, § 5.9) : une adresse n'est jamais reprise.
 * Reprendre une de SES anciennes adresses est permis. L'espace est celui des
 * produits : une catégorie peut porter la même adresse.
 *
 * @throws {ProductSlugTakenError}
 */
export function assertProductSlugFree(
  slug: string,
  holder: ProductSlugHolder | null,
  selfId: string,
): void {
  if (holder !== null && holder.productId !== selfId) {
    throw new ProductSlugTakenError(slug, holder);
  }
}

/** Ce que la boutique fait d'une adresse de produit. */
export type ProductSlugResolution =
  /** L'adresse courante d'un produit en ligne : sa page. */
  | { readonly kind: "current"; readonly productId: string }
  /** Une ancienne adresse d'un produit en ligne : une redirection permanente vers `to`. */
  | { readonly kind: "redirect"; readonly productId: string; readonly to: string };

/**
 * **Que désigne cette adresse ?** (§ 5.9) Un produit en ligne par son
 * adresse courante, ou par une ancienne qui redirige vers la courante. Une
 * adresse inconnue, ou celle d'un produit qui n'est pas en ligne (brouillon,
 * archivé, supprimé), ne désigne rien : la boutique répond « introuvable ».
 */
export function resolveProductSlug(holder: ProductSlugHolder | null): ProductSlugResolution | null {
  if (holder === null || holder.status !== "published" || holder.currentSlug === null) {
    return null;
  }
  return holder.current
    ? { kind: "current", productId: holder.productId }
    : { kind: "redirect", productId: holder.productId, to: holder.currentSlug };
}
