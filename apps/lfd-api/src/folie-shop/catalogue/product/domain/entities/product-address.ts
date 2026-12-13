import type { LocalizedInput } from "../../../shared/domain/localized-text.js";
import { SeoText } from "../../../shared/domain/seo-text.js";
import { Slug } from "../../../shared/domain/slug.js";
import type { ProductSnapshot } from "./product-snapshot.js";

/**
 * L'état que le produit garde pour son adresse. Mutable, et seulement par
 * {@link ProductAddress} : le produit le tient, le délégué le change.
 */
export interface AddressState {
  slug: Slug | null;
  /** Les adresses qu'il a portées avant la courante ; elles redirigent vers elle. */
  formerSlugs: string[];
  seo: SeoText;
}

/** Celui de qui l'adresse dépend : le produit et son état. */
export interface AddressOwner {
  /** @throws {ProductArchivedError | ProductNotFoundError} */
  assertEditable(): void;
}

/**
 * L'adresse d'un brouillon neuf : celle qu'on lui donne, ou aucune.
 *
 * @throws {InvalidSlugError}
 */
export function newAddress(slug: string | null): AddressState {
  return { slug: slug === null ? null : Slug.of(slug), formerSlugs: [], seo: SeoText.EMPTY };
}

/** L'adresse d'un produit relu ; ses value objects revalident. */
export function addressOf(snapshot: ProductSnapshot): AddressState {
  return {
    slug: snapshot.slug === null ? null : Slug.of(snapshot.slug),
    formerSlugs: [...snapshot.formerSlugs],
    seo: snapshot.seo,
  };
}

/** L'adresse à plat, pour l'instantané du produit. */
export function addressSnapshot(
  state: AddressState,
): Pick<ProductSnapshot, "slug" | "formerSlugs" | "seo"> {
  return { slug: state.slug?.value ?? null, formerSlugs: [...state.formerSlugs], seo: state.seo };
}

/**
 * **L'adresse de la page d'un produit** et ses textes pour les moteurs de
 * recherche (`plan-catalogue.md`, § 5.4, § 5.9). Le délégué du produit, comme
 * `ProductPresentation` : chaque geste vérifie d'abord que le produit se
 * modifie encore, puis rend `false` quand rien ne change.
 *
 * Facultative au brouillon, l'adresse est exigée à la publication (§ 5.6).
 * Chaque adresse portée, courante ou ancienne, reste au produit : une
 * ancienne redirige vers la courante tant qu'il est en ligne, et aucune
 * n'est jamais reprise par un autre produit, même supprimé. L'unicité vaut
 * dans l'espace des **produits** (`folie_shop.product_slug`), distinct de
 * celui des catégories : la boutique les route sous des chemins différents.
 * Elle est vérifiée par le geste (`assertProductSlugFree`) et tenue en base.
 */
export class ProductAddress {
  constructor(
    private readonly state: AddressState,
    private readonly owner: AddressOwner,
  ) {}

  /** `null` : pas encore d'adresse. */
  get slug(): string | null {
    return this.state.slug?.value ?? null;
  }
  get formerSlugs(): readonly string[] {
    return this.state.formerSlugs;
  }
  get seo(): SeoText {
    return this.state.seo;
  }

  /**
   * Change l'adresse. L'ancienne rejoint l'historique et redirigera vers la
   * nouvelle (§ 5.9) ; reprendre une ancienne adresse à soi la remet en
   * service. Vaut aussi pour un produit en ligne.
   *
   * @throws {InvalidSlugError}
   * @returns `false` si c'est déjà son adresse.
   */
  changeSlug(raw: string): boolean {
    this.owner.assertEditable();
    const next = Slug.of(raw);
    const current = this.state.slug;
    if (current !== null && next.equals(current)) {
      return false;
    }
    const kept = this.state.formerSlugs.filter((slug) => slug !== next.value);
    this.state.formerSlugs = current === null ? kept : [...kept, current.value];
    this.state.slug = next;
    return true;
  }

  /**
   * `null` : la boutique prend le nom, ou n'affiche pas de description.
   *
   * @throws {InvalidLocalizedTextError | InvalidSeoTextError}
   * @returns `false` si identiques.
   */
  setSeo(title: LocalizedInput | null, description: LocalizedInput | null): boolean {
    this.owner.assertEditable();
    const next = SeoText.of(title, description);
    if (next.equals(this.state.seo)) {
      return false;
    }
    this.state.seo = next;
    return true;
  }
}
