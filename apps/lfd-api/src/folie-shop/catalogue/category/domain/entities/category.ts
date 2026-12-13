import {
  localizedText,
  sameLocalized,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { STORED_INTEGER_MAX } from "../../../shared/domain/stored-integer.js";
import type { ReferenceStatus } from "../../../shared/domain/reference-status.js";
import { SeoText } from "../../../shared/domain/seo-text.js";
import { Slug } from "../../../shared/domain/slug.js";
import {
  CategoryHasActiveContentsError,
  CategoryNotActiveError,
  CategoryNotArchivedError,
  CategoryNotFoundError,
  InvalidCategoryRankError,
} from "../errors/category-errors.js";
import type { CategoryContents } from "../ports/category-contents.js";
import type { CategoryParent } from "../ports/category-lineage.js";
import { assertNoCycle, assertParentActive } from "../services/category-placement.js";
import {
  CategoryTemplate,
  type CategoryTemplateInput,
} from "../value-objects/category-template.js";
import type { CategorySnapshot } from "./category-snapshot.js";

const NAME_FIELD = "nom de la catégorie";

/** Ce qu'une catégorie neuve reçoit. */
export interface DeclareCategoryInput {
  readonly id: string;
  readonly name: LocalizedInput;
  /** Le parent et ses ancêtres, ou `null` pour une racine. */
  readonly parent: CategoryParent | null;
  readonly slug: string;
  readonly template: CategoryTemplateInput;
}

/**
 * **Une catégorie** du catalogue et son gabarit (`plan-catalogue.md`, § 5.3).
 *
 * Un agrégat ne voit pas ses frères : ce qu'il faut savoir de l'arbre (les
 * ancêtres d'un parent, les sous-catégories en service) lui est APPORTÉ par
 * un port de lecture, et c'est lui qui décide. De même l'unicité de
 * l'adresse : le geste la vérifie (`assertCategorySlugFree`), la base la
 * tient pour la course.
 *
 * Une catégorie archivée refuse toute modification ; une supprimée n'existe
 * plus pour aucun geste (404). Aucune ligne n'est détruite.
 */
export class Category {
  private constructor(
    readonly id: string,
    private currentName: LocalizedText,
    private currentParentId: string | null,
    private currentSlug: Slug,
    private readonly formerSlugList: string[],
    private currentRank: number,
    private currentTemplate: CategoryTemplate,
    private currentSeo: SeoText,
    private currentStatus: ReferenceStatus,
  ) {}

  /**
   * Déclare une catégorie en service, au rang 0 parmi ses sœurs.
   *
   * @throws {InvalidLocalizedTextError} un nom sans français.
   * @throws {InvalidSlugError} une adresse hors de la forme.
   * @throws {InvalidCategoryTemplateError | InvalidParcelError} un gabarit mal formé.
   * @throws {ParentCategoryNotActiveError} un parent archivé ou supprimé.
   */
  static declare(input: DeclareCategoryInput): Category {
    const name = localizedText(NAME_FIELD, input.name);
    if (input.parent !== null) {
      assertParentActive(input.parent);
    }
    return new Category(
      input.id,
      name,
      input.parent?.id ?? null,
      Slug.of(input.slug),
      [],
      0,
      CategoryTemplate.of(input.template),
      SeoText.EMPTY,
      "active",
    );
  }

  /** Relit une catégorie rangée ; ses value objects revalident. */
  static rehydrate(snapshot: CategorySnapshot): Category {
    return new Category(
      snapshot.id,
      snapshot.name,
      snapshot.parentId,
      Slug.of(snapshot.slug),
      [...snapshot.formerSlugs],
      snapshot.rank,
      CategoryTemplate.of(snapshot.template),
      SeoText.of(snapshot.seoTitle, snapshot.seoDescription),
      snapshot.status,
    );
  }

  get name(): LocalizedText {
    return this.currentName;
  }

  get parentId(): string | null {
    return this.currentParentId;
  }

  get slug(): string {
    return this.currentSlug.value;
  }

  get formerSlugs(): readonly string[] {
    return this.formerSlugList;
  }

  get rank(): number {
    return this.currentRank;
  }

  get template(): CategoryTemplate {
    return this.currentTemplate;
  }

  get seo(): SeoText {
    return this.currentSeo;
  }

  get status(): ReferenceStatus {
    return this.currentStatus;
  }

  /** @returns `false` si le nom est déjà celui-là. */
  rename(name: LocalizedInput): boolean {
    this.assertActive();
    const next = localizedText(NAME_FIELD, name);
    if (sameLocalized(next, this.currentName)) {
      return false;
    }
    this.currentName = next;
    return true;
  }

  /**
   * Ne refuse que la forme : les produits déjà en ligne ne sont pas dépubliés,
   * le gabarit s'applique à la prochaine publication (§ 5.3).
   *
   * @returns `false` si le gabarit est identique.
   */
  changeTemplate(input: CategoryTemplateInput): boolean {
    this.assertActive();
    const next = CategoryTemplate.of(input);
    if (next.equals(this.currentTemplate)) {
      return false;
    }
    this.currentTemplate = next;
    return true;
  }

  /**
   * Range la catégorie sous un autre parent, ou à la racine (`null`).
   *
   * @throws {CategoryCycleError} le parent est elle-même ou l'une de ses descendantes.
   * @throws {ParentCategoryNotActiveError} un parent archivé ou supprimé.
   * @returns `false` si elle y est déjà.
   */
  move(parent: CategoryParent | null): boolean {
    this.assertActive();
    const nextId = parent?.id ?? null;
    if (nextId === this.currentParentId) {
      return false;
    }
    if (parent !== null) {
      assertNoCycle({ id: this.id, name: this.currentName.fr }, parent);
      assertParentActive(parent);
    }
    this.currentParentId = nextId;
    return true;
  }

  /**
   * Le rang parmi ses sœurs ; le menu les range par rang, puis par nom.
   *
   * @throws {InvalidCategoryRankError} un rang négatif ou non entier.
   * @returns `false` si c'est déjà son rang.
   */
  setRank(rank: number): boolean {
    this.assertActive();
    if (!Number.isInteger(rank) || rank < 0 || rank > STORED_INTEGER_MAX) {
      throw new InvalidCategoryRankError(rank);
    }
    if (rank === this.currentRank) {
      return false;
    }
    this.currentRank = rank;
    return true;
  }

  /**
   * Change l'adresse de la page. L'ancienne rejoint l'historique et redirigera
   * vers la nouvelle (§ 5.9) ; reprendre une ancienne adresse à soi la remet
   * en service. L'unicité entre catégories est vérifiée par le geste.
   *
   * @throws {InvalidSlugError}
   * @returns `false` si c'est déjà son adresse.
   */
  changeSlug(raw: string): boolean {
    this.assertActive();
    const next = Slug.of(raw);
    if (next.equals(this.currentSlug)) {
      return false;
    }
    const reused = this.formerSlugList.indexOf(next.value);
    if (reused >= 0) {
      this.formerSlugList.splice(reused, 1);
    }
    this.formerSlugList.push(this.currentSlug.value);
    this.currentSlug = next;
    return true;
  }

  /** `null` : la boutique prend le nom, ou n'affiche pas de description. @returns `false` si identiques. */
  setSeo(title: LocalizedInput | null, description: LocalizedInput | null): boolean {
    this.assertActive();
    const next = SeoText.of(title, description);
    if (next.equals(this.currentSeo)) {
      return false;
    }
    this.currentSeo = next;
    return true;
  }

  /**
   * Sort la catégorie du menu ; `contents` dit ce qu'elle contient encore de vivant.
   *
   * @throws {CategoryHasActiveContentsError} une sous-catégorie est en service,
   *         ou un produit non archivé y est rangé.
   */
  archive(contents: CategoryContents): boolean {
    if (this.currentStatus === "archived") {
      return false;
    }
    this.assertActive();
    if (contents.activeSubcategories > 0 || contents.activeProducts > 0) {
      throw new CategoryHasActiveContentsError(this.currentName.fr, contents);
    }
    this.currentStatus = "archived";
    return true;
  }

  /** @throws {ParentCategoryNotActiveError} son parent (`null` : racine) est archivé ou supprimé. */
  restore(parent: CategoryParent | null): boolean {
    if (this.currentStatus === "active") {
      return false;
    }
    this.assertArchived();
    if (parent !== null) {
      assertParentActive(parent);
    }
    this.currentStatus = "active";
    return true;
  }

  /** @throws {CategoryNotArchivedError} une catégorie en service : elle s'archive d'abord. */
  delete(): void {
    this.assertArchived();
    this.currentStatus = "deleted";
  }

  toPersistence(): CategorySnapshot {
    return {
      id: this.id,
      name: this.currentName,
      parentId: this.currentParentId,
      slug: this.currentSlug.value,
      formerSlugs: [...this.formerSlugList],
      rank: this.currentRank,
      template: this.currentTemplate.toInput(),
      seoTitle: this.currentSeo.title,
      seoDescription: this.currentSeo.description,
      status: this.currentStatus,
    };
  }

  private assertActive(): void {
    this.assertNotDeleted();
    if (this.currentStatus !== "active") {
      throw new CategoryNotActiveError(this.currentName.fr);
    }
  }

  private assertArchived(): void {
    this.assertNotDeleted();
    if (this.currentStatus !== "archived") {
      throw new CategoryNotArchivedError(this.currentName.fr);
    }
  }

  private assertNotDeleted(): void {
    if (this.currentStatus === "deleted") {
      throw new CategoryNotFoundError(this.id);
    }
  }
}
