import {
  BusinessError,
  type PublicErrorFacts,
} from "../../../../../platform/shared/errors/app-error.js";
import type { PublicationGap } from "../services/publication-gaps.js";

/**
 * Les refus de la mise en ligne et de l'adresse d'un produit
 * (`plan-catalogue.md`, § 5.6, § 5.7, § 5.9). Chaque message nomme le cas et
 * le geste de sortie : il est lu par l'équipe du catalogue, sans le code sous
 * les yeux.
 */

function listed(gaps: readonly PublicationGap[]): string {
  return gaps.map((gap) => gap.message).join(" ; ");
}

/**
 * Le produit ne remplit pas la règle de publication. Les manques sont dans
 * le message, et en données dans `gaps` ; la réponse HTTP n'en porte que le
 * nombre (`gapCount`) — un fait publiable est un nombre sans contenu —, et
 * l'écran relit la liste par `GET …/publication-gaps`.
 */
export class ProductNotPublishableError extends BusinessError {
  override readonly facts: PublicErrorFacts;

  constructor(
    name: string,
    readonly gaps: readonly PublicationGap[],
  ) {
    super(
      "folie_shop.product.not_publishable",
      `Le produit « ${name} » ne peut pas être mis en ligne : ${listed(gaps)}.`,
    );
    this.facts = { gapCount: gaps.length };
  }
}

/**
 * Le produit est en ligne, et le geste lui retirerait ce que la règle de
 * publication exige : la boutique montrerait une fiche incomplète.
 */
export class PublishedProductWouldBreakError extends BusinessError {
  override readonly facts: PublicErrorFacts;

  constructor(
    name: string,
    readonly gaps: readonly PublicationGap[],
  ) {
    super(
      "folie_shop.product.publication_would_break",
      `Le produit « ${name} » est en ligne, et ce geste le laisserait incomplet : ${listed(gaps)}. Complétez d'abord le produit, ou dépubliez-le avant ce geste.`,
    );
    this.facts = { gapCount: gaps.length };
  }
}

/** Un produit en ligne ne s'archive pas : il se dépublie d'abord (§ 5.7). */
export class ProductPublishedError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.product.published",
      `Le produit « ${name} » est en ligne : dépubliez-le d'abord, puis archivez-le.`,
    );
  }
}

/** Dépublier ne vaut que pour un produit en ligne (§ 5.7). */
export class ProductNotPublishedError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.product.not_published",
      `Le produit « ${name} » n'est pas en ligne : il n'y a rien à dépublier.`,
    );
  }
}

/** Ce que le message dit du produit qui tient l'adresse. */
export interface ProductSlugHolderDescription {
  readonly name: string;
  readonly status: "draft" | "published" | "archived" | "deleted";
  readonly current: boolean;
}

/**
 * L'adresse est déjà portée — ou l'a été — par un autre produit. Une adresse
 * n'est jamais reprise (§ 5.9) : un lien partagé ou un résultat de recherche
 * mènerait ailleurs.
 *
 * @param holder `null` quand c'est la base qui a refusé (deux saisies
 *        simultanées) : on sait que l'adresse est prise, pas par lequel.
 */
export class ProductSlugTakenError extends BusinessError {
  constructor(slug: string, holder: ProductSlugHolderDescription | null) {
    super("folie_shop.product.slug_taken", slugTakenMessage(slug, holder));
  }
}

const HOLDER_STATES: Readonly<Record<ProductSlugHolderDescription["status"], string>> = {
  draft: " (brouillon)",
  published: " (en ligne)",
  archived: " (archivé)",
  deleted: "",
};

function slugTakenMessage(slug: string, holder: ProductSlugHolderDescription | null): string {
  const exit = "Choisissez une autre adresse.";
  if (holder === null) {
    return `L'adresse « ${slug} » vient d'être prise par un autre produit : ${exit}`;
  }
  if (holder.status === "deleted") {
    return `L'adresse « ${slug} » a appartenu au produit supprimé « ${holder.name} » : une adresse n'est jamais reprise. ${exit}`;
  }
  const where = HOLDER_STATES[holder.status];
  return holder.current
    ? `L'adresse « ${slug} » est celle du produit « ${holder.name} »${where}. ${exit}`
    : `L'adresse « ${slug} » est une ancienne adresse du produit « ${holder.name} »${where}, qui redirige vers lui : une adresse n'est jamais reprise. ${exit}`;
}
