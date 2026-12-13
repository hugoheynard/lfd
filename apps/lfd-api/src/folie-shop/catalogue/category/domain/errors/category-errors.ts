import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de la catégorie. Chaque message nomme le cas et le geste de
 * sortie : il est lu par l'équipe du catalogue, sans le code sous les yeux.
 */

export class CategoryNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.category.not_found",
      `La catégorie « ${id} » n'existe pas ou a été supprimée : rechargez la liste des catégories.`,
    );
  }
}

/** Le parent désigné n'existe pas du tout ; un parent supprimé, lui, est refusé par l'agrégat. */
export class ParentCategoryNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.category.parent_not_found",
      `La catégorie parente « ${id} » n'existe pas : rechargez la liste des catégories et choisissez-en une autre.`,
    );
  }
}

/** Une catégorie archivée ne se modifie pas : on la restaure d'abord. */
export class CategoryNotActiveError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.category.not_active",
      `La catégorie « ${name} » est archivée : restaurez-la avant de la modifier.`,
    );
  }
}

/** Supprimer ne vaut que pour une catégorie archivée. */
export class CategoryNotArchivedError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.category.not_archived",
      `La catégorie « ${name} » n'est pas archivée : seule une catégorie archivée se supprime. Archivez-la d'abord.`,
    );
  }
}

/**
 * Le parent choisi n'est pas en service. Une catégorie ne se range ni ne se
 * restaure sous une catégorie archivée ou supprimée : elle disparaîtrait du
 * menu avec elle.
 */
export class ParentCategoryNotActiveError extends BusinessError {
  constructor(parentName: string, parentStatus: "archived" | "deleted") {
    super(
      "folie_shop.category.parent_not_active",
      parentStatus === "archived"
        ? `La catégorie parente « ${parentName} » est archivée : restaurez-la d'abord, ou choisissez un autre parent.`
        : `La catégorie parente « ${parentName} » a été supprimée : choisissez un autre parent, ou rangez la catégorie à la racine.`,
    );
  }
}

/** Ranger une catégorie sous elle-même ou sous une de ses descendantes ferait une boucle. */
export class CategoryCycleError extends BusinessError {
  constructor(name: string, parentName: string | null) {
    super(
      "folie_shop.category.cycle",
      parentName === null
        ? `La catégorie « ${name} » ne peut pas être rangée sous elle-même : choisissez un autre parent.`
        : `La catégorie « ${name} » ne peut pas être rangée sous « ${parentName} », l'une de ses sous-catégories : choisissez un parent hors de sa branche.`,
    );
  }
}

/**
 * `archive()` : tant qu'une sous-catégorie est en service ou qu'un produit
 * non archivé y est rangé, ils resteraient vivants dans une catégorie sortie
 * du menu.
 */
export class CategoryHasActiveContentsError extends BusinessError {
  constructor(
    name: string,
    contents: { readonly activeSubcategories: number; readonly activeProducts: number },
  ) {
    super("folie_shop.category.has_active_contents", contentsMessage(name, contents));
  }
}

function contentsMessage(
  name: string,
  contents: { readonly activeSubcategories: number; readonly activeProducts: number },
): string {
  const held: string[] = [];
  if (contents.activeSubcategories > 0) {
    held.push(`${String(contents.activeSubcategories)} sous-catégorie(s) en service`);
  }
  if (contents.activeProducts > 0) {
    held.push(`${String(contents.activeProducts)} produit(s) non archivé(s)`);
  }
  return `La catégorie « ${name} » contient encore ${held.join(" et ")} : archivez-les ou rangez-les ailleurs d'abord.`;
}

/**
 * L'adresse est déjà portée — ou l'a été — par une autre catégorie. Une
 * adresse n'est jamais reprise (`plan-catalogue.md`, § 5.9) : un lien partagé
 * ou un résultat de recherche mènerait ailleurs.
 *
 * @param holder `null` quand c'est la base qui a refusé (deux saisies
 *        simultanées) : on sait que l'adresse est prise, pas par laquelle.
 */
export class CategorySlugTakenError extends BusinessError {
  constructor(slug: string, holder: CategorySlugHolderDescription | null) {
    super("folie_shop.category.slug_taken", slugTakenMessage(slug, holder));
  }
}

/** Ce que le message dit de la catégorie qui tient l'adresse. */
export interface CategorySlugHolderDescription {
  readonly name: string;
  readonly status: "active" | "archived" | "deleted";
  readonly current: boolean;
}

function slugTakenMessage(slug: string, holder: CategorySlugHolderDescription | null): string {
  const exit = "Choisissez une autre adresse.";
  if (holder === null) {
    return `L'adresse « ${slug} » vient d'être prise par une autre catégorie : ${exit}`;
  }
  if (holder.status === "deleted") {
    return `L'adresse « ${slug} » a appartenu à la catégorie supprimée « ${holder.name} » : une adresse n'est jamais reprise. ${exit}`;
  }
  const where = holder.status === "archived" ? " (archivée)" : "";
  return holder.current
    ? `L'adresse « ${slug} » est celle de la catégorie « ${holder.name} »${where}. ${exit}`
    : `L'adresse « ${slug} » est une ancienne adresse de la catégorie « ${holder.name} »${where}, qui redirige vers elle : une adresse n'est jamais reprise. ${exit}`;
}

export class InvalidCategoryRankError extends DomainError {
  constructor(rank: number) {
    super(
      "folie_shop.category.rank_invalid",
      `Le rang ${String(rank)} n'est pas valable : saisissez un nombre entier positif ou nul (0 place la catégorie en tête de ses sœurs).`,
    );
  }
}

export class InvalidCategoryTemplateError extends DomainError {
  constructor(axis: string) {
    super(
      "folie_shop.category.template_invalid",
      `« ${axis} » n'est pas un axe de déclinaison : le gabarit n'exige que « size » (taille), « colour » (couleur) ou « format ».`,
    );
  }
}
