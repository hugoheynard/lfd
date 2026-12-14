import {
  localizedText,
  sameLocalized,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import type { ReferenceStatus } from "../../../shared/domain/reference-status.js";
import { SeoText } from "../../../shared/domain/seo-text.js";
import { Slug } from "../../../shared/domain/slug.js";
import {
  CollectionNotActiveError,
  CollectionNotArchivedError,
  CollectionNotFoundError,
} from "../errors/collection-errors.js";
import type { CollectionProductFacts } from "../ports/collection-products.js";
import { withoutProduct, withProduct } from "../services/collection-membership.js";
import { collectionOrderOf } from "../services/collection-order.js";
import { formerSlugsAfter } from "../services/collection-slug.js";
import { coverUrlOf } from "../value-objects/collection-cover.js";
import { CollectionSchedule } from "../value-objects/collection-schedule.js";
import type { CollectionSnapshot, DeclareCollectionInput } from "./collection-snapshot.js";

const NAME_FIELD = "nom de la collection";

/**
 * **Une collection** — la mise en avant (`plan-catalogue.md`, § 5.11) : la
 * catégorie range, la collection met en avant, dans l'ordre que l'équipe
 * choisit. Elle référence ses produits par identifiant ; ce qu'il faut en
 * savoir pour en accepter un lui est APPORTÉ par un port, et elle décide. Un
 * produit archivé garde sa place ; un supprimé cesse de compter (le dépôt ne
 * le rend plus). Archivée, elle refuse toute modification ; supprimée, elle
 * n'existe plus pour aucun geste (404). Aucune ligne n'est détruite.
 */
export class Collection {
  private constructor(
    readonly id: string,
    private currentName: LocalizedText,
    private currentSlug: Slug,
    private formerSlugList: string[],
    private productList: string[],
    private currentSchedule: CollectionSchedule,
    private currentCover: string | null,
    private currentSeo: SeoText,
    private currentStatus: ReferenceStatus,
  ) {}

  /**
   * Déclare une collection en service, vide, sans fenêtre ni couverture.
   *
   * @throws {InvalidLocalizedTextError} un nom sans français.
   * @throws {InvalidSlugError} une adresse hors de la forme.
   */
  static declare(input: DeclareCollectionInput): Collection {
    return new Collection(
      input.id,
      localizedText(NAME_FIELD, input.name),
      Slug.of(input.slug),
      [],
      [],
      CollectionSchedule.ALWAYS,
      null,
      SeoText.EMPTY,
      "active",
    );
  }

  /** Relit une collection rangée ; ses value objects revalident. */
  static rehydrate(snapshot: CollectionSnapshot): Collection {
    return new Collection(
      snapshot.id,
      snapshot.name,
      Slug.of(snapshot.slug),
      [...snapshot.formerSlugs],
      [...snapshot.productIds],
      CollectionSchedule.of(snapshot.startsAt, snapshot.endsAt),
      snapshot.coverUrl === null ? null : coverUrlOf(snapshot.coverUrl),
      SeoText.of(snapshot.seoTitle, snapshot.seoDescription),
      snapshot.status,
    );
  }

  get name(): LocalizedText {
    return this.currentName;
  }

  get slug(): string {
    return this.currentSlug.value;
  }

  get productIds(): readonly string[] {
    return this.productList;
  }

  /** La fenêtre d'affichage posée par `schedule()`. */
  get window(): CollectionSchedule {
    return this.currentSchedule;
  }

  get coverUrl(): string | null {
    return this.currentCover;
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
   * Change l'adresse de la page ; l'ancienne rejoint l'historique et
   * redirigera (§ 5.9), comme pour le produit et la catégorie.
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
    this.formerSlugList = [
      ...formerSlugsAfter(this.formerSlugList, this.currentSlug.value, next.value),
    ];
    this.currentSlug = next;
    return true;
  }

  /**
   * Met un produit dans la collection, à `position` (0 : en tête) ou en
   * dernier (`withProduct`). Un produit archivé entre : il ne paraîtra en
   * boutique qu'une fois republié ; un supprimé, un doublon ou une place hors
   * de la liste sont refusés.
   *
   * @returns la place qu'il occupe.
   */
  addProduct(product: CollectionProductFacts, position?: number): number {
    this.assertActive();
    const next = withProduct(this.productList, product, position, this.currentName.fr);
    this.productList = [...next.list];
    return next.at;
  }

  /** @throws {ProductNotInCollectionError} il n'y est pas. */
  removeProduct(productId: string): void {
    this.assertActive();
    this.productList = [...withoutProduct(this.productList, productId, this.currentName.fr)];
  }

  /**
   * Range les produits dans l'ordre donné : c'est le geste du merchandising.
   *
   * @throws {CollectionOrderNotAPermutationError} pas chaque produit une fois exactement.
   * @returns `false` si c'est déjà l'ordre.
   */
  reorder(productIds: readonly string[]): boolean {
    this.assertActive();
    const next = collectionOrderOf(this.productList, productIds);
    if (next.every((id, index) => id === this.productList[index])) {
      return false;
    }
    this.productList = [...next];
    return true;
  }

  /**
   * Programme l'affichage ; `null` laisse un bord ouvert.
   *
   * @throws {InvalidCollectionScheduleError} une fin au début ou avant.
   * @returns `false` si la fenêtre est la même.
   */
  schedule(startsAt: Date | null, endsAt: Date | null): boolean {
    this.assertActive();
    const next = CollectionSchedule.of(startsAt, endsAt);
    if (next.equals(this.currentSchedule)) {
      return false;
    }
    this.currentSchedule = next;
    return true;
  }

  /**
   * Pose la couverture, par son URL de médiathèque ; `null` la retire. Que
   * l'image y soit déposée, le geste le vérifie avant, comme pour le produit.
   *
   * @throws {InvalidCollectionCoverError} une adresse vide.
   * @returns `false` si c'est déjà la couverture.
   */
  setCover(url: string | null): boolean {
    this.assertActive();
    const next = url === null ? null : coverUrlOf(url);
    if (next === this.currentCover) {
      return false;
    }
    this.currentCover = next;
    return true;
  }

  /**
   * Remplace une image par une autre à la demande de la médiathèque — archivée
   * comprise : ce n'est pas un geste sur la collection, l'image change d'adresse.
   *
   * @returns `false` si la couverture n'était pas `from`.
   */
  repointCover(from: string, to: string): boolean {
    this.assertNotDeleted();
    if (this.currentCover !== from) {
      return false;
    }
    this.currentCover = coverUrlOf(to);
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

  /** Sort la collection de la boutique ; archiver une archivée ne fait rien (§ 5.7). */
  archive(): boolean {
    if (this.currentStatus === "archived") {
      return false;
    }
    this.assertActive();
    this.currentStatus = "archived";
    return true;
  }

  /** La remet en service, avec ses produits à leur place ; restaurer une en service ne fait rien. */
  restore(): boolean {
    if (this.currentStatus === "active") {
      return false;
    }
    this.assertArchived();
    this.currentStatus = "active";
    return true;
  }

  /** @throws {CollectionNotArchivedError} une collection en service : elle s'archive d'abord. */
  delete(): void {
    this.assertArchived();
    this.currentStatus = "deleted";
  }

  toPersistence(): CollectionSnapshot {
    return {
      id: this.id,
      name: this.currentName,
      slug: this.currentSlug.value,
      formerSlugs: [...this.formerSlugList],
      productIds: [...this.productList],
      startsAt: this.currentSchedule.startsAt,
      endsAt: this.currentSchedule.endsAt,
      coverUrl: this.currentCover,
      seoTitle: this.currentSeo.title,
      seoDescription: this.currentSeo.description,
      status: this.currentStatus,
    };
  }

  private assertActive(): void {
    this.assertNotDeleted();
    if (this.currentStatus !== "active") {
      throw new CollectionNotActiveError(this.currentName.fr);
    }
  }

  private assertArchived(): void {
    this.assertNotDeleted();
    if (this.currentStatus !== "archived") {
      throw new CollectionNotArchivedError(this.currentName.fr);
    }
  }

  private assertNotDeleted(): void {
    if (this.currentStatus === "deleted") {
      throw new CollectionNotFoundError(this.id);
    }
  }
}
