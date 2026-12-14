import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de la collection (`plan-catalogue.md`, § 5.11). Chaque message
 * nomme le cas et le geste de sortie : il est lu par l'équipe du catalogue,
 * sans le code sous les yeux.
 */

export class CollectionNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.collection.not_found",
      `La collection « ${id} » n'existe pas ou a été supprimée : rechargez la liste des collections.`,
    );
  }
}

/** Une collection archivée ne se modifie pas : on la restaure d'abord. */
export class CollectionNotActiveError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.collection.not_active",
      `La collection « ${name} » est archivée : restaurez-la avant de la modifier.`,
    );
  }
}

/** Supprimer ne vaut que pour une collection archivée (§ 5.7). */
export class CollectionNotArchivedError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.collection.not_archived",
      `La collection « ${name} » n'est pas archivée : seule une collection archivée se supprime. Archivez-la d'abord.`,
    );
  }
}

/** Le produit désigné n'existe pas du tout. */
export class CollectionProductNotFoundError extends ResourceNotFoundError {
  constructor(productId: string) {
    super(
      "folie_shop.collection.product_not_found",
      `Le produit « ${productId} » n'existe pas : rechargez la liste des produits et choisissez-en un autre.`,
    );
  }
}

/** Un produit supprimé ne revient sur aucun écran, ni dans une collection. */
export class CollectionProductDeletedError extends ResourceNotFoundError {
  constructor(productName: string) {
    super(
      "folie_shop.collection.product_deleted",
      `Le produit « ${productName} » a été supprimé : il ne peut plus entrer dans une collection. Choisissez-en un autre.`,
    );
  }
}

export class ProductAlreadyInCollectionError extends BusinessError {
  constructor(productName: string, collectionName: string) {
    super(
      "folie_shop.collection.product_already_in",
      `Le produit « ${productName} » est déjà dans la collection « ${collectionName} » : changez plutôt sa place dans l'ordre.`,
    );
  }
}

export class ProductNotInCollectionError extends BusinessError {
  constructor(productId: string, collectionName: string) {
    super(
      "folie_shop.collection.product_not_in",
      `Le produit « ${productId} » n'est pas dans la collection « ${collectionName} » : rechargez la collection.`,
    );
  }
}

export class InvalidCollectionPositionError extends DomainError {
  constructor(position: number, size: number) {
    super(
      "folie_shop.collection.position_invalid",
      `La place ${String(position)} n'existe pas : choisissez un nombre entier de 0 (en tête) à ${String(size)} (en dernier).`,
    );
  }
}

/** Réordonner reprend chaque produit de la collection une fois, aucun de plus. */
export class CollectionOrderNotAPermutationError extends DomainError {
  constructor(missing: readonly string[], unexpected: readonly string[]) {
    super(
      "folie_shop.collection.order_not_a_permutation",
      `Le nouvel ordre doit reprendre chaque produit de la collection une fois${describe(missing, unexpected)} : rechargez la collection et recommencez.`,
    );
  }
}

function describe(missing: readonly string[], unexpected: readonly string[]): string {
  const parts = [
    missing.length > 0 ? `il manque ${missing.join(", ")}` : null,
    unexpected.length > 0 ? `en trop ou en double : ${unexpected.join(", ")}` : null,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? "" : ` (${parts.join(" ; ")})`;
}

export class InvalidCollectionScheduleError extends DomainError {
  constructor() {
    super(
      "folie_shop.collection.schedule_invalid",
      "La fin de l'affichage doit venir après son début : corrigez l'une des deux dates, ou laissez-en une vide.",
    );
  }
}

export class InvalidCollectionCoverError extends DomainError {
  constructor() {
    super(
      "folie_shop.collection.cover_invalid",
      "L'image de couverture n'a pas d'adresse lisible : choisissez-la de nouveau dans la médiathèque.",
    );
  }
}

/** La collection ne porte qu'une image déposée à la médiathèque, comme le produit (§ 5.8). */
export class UnknownCollectionCoverError extends ResourceNotFoundError {
  constructor(url: string) {
    super(
      "folie_shop.collection.cover_unknown",
      `L'image ${url} n'est pas dans la médiathèque : déposez-la d'abord, puis choisissez-la comme couverture.`,
    );
  }
}

/**
 * L'adresse est déjà portée — ou l'a été — par une autre collection. Une
 * adresse n'est jamais reprise (`plan-catalogue.md`, § 5.9).
 *
 * @param holder `null` quand c'est la base qui a refusé (deux saisies simultanées).
 */
export class CollectionSlugTakenError extends BusinessError {
  constructor(slug: string, holder: CollectionSlugHolderDescription | null) {
    super("folie_shop.collection.slug_taken", slugTakenMessage(slug, holder));
  }
}

/** Ce que le message dit de la collection qui tient l'adresse. */
export interface CollectionSlugHolderDescription {
  readonly name: string;
  readonly status: "active" | "archived" | "deleted";
  readonly current: boolean;
}

function slugTakenMessage(slug: string, holder: CollectionSlugHolderDescription | null): string {
  const exit = "Choisissez une autre adresse.";
  if (holder === null) {
    return `L'adresse « ${slug} » vient d'être prise par une autre collection : ${exit}`;
  }
  if (holder.status === "deleted") {
    return `L'adresse « ${slug} » a appartenu à la collection supprimée « ${holder.name} » : une adresse n'est jamais reprise. ${exit}`;
  }
  const where = holder.status === "archived" ? " (archivée)" : "";
  return holder.current
    ? `L'adresse « ${slug} » est celle de la collection « ${holder.name} »${where}. ${exit}`
    : `L'adresse « ${slug} » est une ancienne adresse de la collection « ${holder.name} »${where}, qui redirige vers elle : une adresse n'est jamais reprise. ${exit}`;
}
