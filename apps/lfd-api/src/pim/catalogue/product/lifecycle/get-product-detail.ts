import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { PimContents } from "../../../changes/application/pim-contents.js";
import { productDetailKey, recordContent } from "../../../changes/application/pim-content-keys.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PimJournalReader } from "../../../journal/pim-journal-reader.js";
import { isContentFact } from "../domain/content-facts.js";
import { ProductNotFoundError } from "../domain/errors/product-errors.js";
import { EditorialReader } from "../domain/ports/editorial-reader.js";
import type { ProductEditorialView, ProductMediaRecord } from "../domain/ports/editorial-reader.js";
import {
  ProductRepository,
  type ProductRecord,
  type VariantRecord,
} from "../domain/ports/product.repository.js";
import { ReadinessReader } from "../domain/ports/readiness.reader.js";
import { VariantVisualsReader } from "../domain/ports/variant-visuals.reader.js";
import { NO_OWN_VISUALS, type OwnVisuals } from "../domain/services/variant-visuals.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { requireCategory } from "../../category/domain/services/category-lookup.js";
import { CategoryRepository } from "../../category/domain/ports/category.repository.js";
import { audienceView, type AudienceView } from "../sale/audience-view.js";
import { DetachmentLineageReader } from "../domain/ports/detachment-lineage.reader.js";
import { detachmentLineageOf, type ProductLineage } from "../variants/detachment-lineage-view.js";

/** Détail complet : le socle, sa couche éditoriale, ses visuels et sa signature. */
export type ProductDetail = Omit<ProductRecord, "variants"> &
  AudienceView & {
    readonly variants: readonly (VariantRecord & {
      readonly internalLabel: string;
      /** Ses photos propres ; `null` par usage = celle de la fiche. */
      readonly ownVisuals: OwnVisuals;
    })[];
    readonly editorial: ProductEditorialView | null;
    readonly media: readonly ProductMediaRecord[];
    /** `null` = personne ne s'est prononcé sur cette fiche. */
    readonly readiness: {
      readonly readyAt: string;
      /** L'id de fiche, ou une valeur qui ne désigne personne : l'écran s'en sert quand le nom manque. */
      readonly readyBy: string;
      /** « Prénom Nom » du signataire ; `null` = l'auteur ne désigne aucune fiche. */
      readonly readyByName: string | null;
    } | null;
    /**
     * Quand le contenu de la fiche a bougé pour la dernière fois.
     *
     * @deprecated Mesure fausse dans les deux sens, remplacée par
     *   {@link ProductDetail.readinessStale}. Elle lit `product.updated_at`, un
     *   `@updatedAt` posé sur la ligne qui porte `status` : **mettre en vente
     *   périmait donc la signature qui justifiait la mise en vente**. Et elle
     *   ignore `ProductContextVat` et la dérogation de canaux (table retirée
     *   en L4), si bien qu'un
     *   changement de taux ou de canal ne périmait rien.
     *
     *   Le champ reste servi UN déploiement, le temps que les fronts en ligne
     *   basculent sur `readinessStale` (audit 2026-09-01, tranche 3 — étendre,
     *   basculer, resserrer). À supprimer au resserrement, avec la méthode
     *   `ReadinessReader.contentUpdatedAt` qui n'aura plus de lecteur.
     */
    readonly contentUpdatedAt: string | null;
    /**
     * La signature vaut-elle encore ?
     *
     * `false` quand personne n'a signé — il n'y a alors rien à périmer, et rendre
     * `true` ferait afficher un avertissement sur une fiche que nul n'a validée.
     *
     * Calculé sur les **faits** et non sur des horodatages de ligne : le journal
     * dit précisément ce qui a changé, dans la même transaction que l'écriture,
     * et il ne confond pas un statut avec un prix. Cf.
     * `domain/content-facts.ts` pour le tri, et l'audit du 2026-09-01 pour ce que
     * l'ancienne mesure affirmait de faux.
     */
    readonly readinessStale: boolean;
    /** D'où vient la fiche, et ce que ses déclinaisons archivées sont devenues. */
    readonly lineage: ProductLineage;
  };

export class GetProductDetailQuery {
  constructor(readonly id: string) {}
}

@QueryHandler(GetProductDetailQuery)
export class GetProductDetailHandler implements IQueryHandler<
  GetProductDetailQuery,
  ProductDetail | null
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly editorials: EditorialReader,
    private readonly readiness: ReadinessReader,
    private readonly journal: PimJournalReader,
    private readonly clock: Clock,
    private readonly staffAuthors: StaffAuthorDirectory,
    private readonly categories: CategoryRepository,
    private readonly lineage: DetachmentLineageReader,
    private readonly contents: PimContents,
    private readonly variantVisuals: VariantVisualsReader,
  ) {}

  /**
   * Servi sous le numéro `pim`, sous la clé de la fiche : une ligne par fiche
   * dans l'objet. Deux parts lues hors du schéma `pim` y entrent, et c'est
   * accepté (`le-cache-du-back-office.md`, § 5.3) : la péremption de la
   * signature — un fait de contenu accompagne toujours une écriture d'une
   * table versionnée — et le nom du signataire, qui reste l'ancien jusqu'au
   * prochain changement du référentiel. Une fiche inconnue n'est pas rangée.
   */
  async execute(query: GetProductDetailQuery): Promise<ProductDetail | null> {
    try {
      return await this.contents.contentOf(
        productDetailKey(query.id),
        () => this.fromBase(query),
        recordContent<ProductDetail>("id", "variants"),
      );
    } catch (error) {
      if (error instanceof UnknownProductDetail) {
        return null;
      }
      throw error;
    }
  }

  private async fromBase(query: GetProductDetailQuery): Promise<ProductDetail> {
    const product = await this.products.findById(query.id);
    if (product === null) {
      throw new UnknownProductDetail(query.id);
    }
    // Une supprimée est absente partout, son détail compris : un 404 nommé
    // (`la-fiche-supprimee.md`, point 5). L'inconnue garde son
    // `null` d'avant — un contrat servi qu'on ne change pas en passant.
    if (product.status === "deleted") {
      throw new ProductNotFoundError(query.id);
    }
    const [editorial, media, own, readiness, contentUpdatedAt, category, lineage] =
      await Promise.all([
        this.editorials.findByProduct(query.id),
        this.editorials.mediaOf(query.id),
        this.variantVisuals.ofProducts([query.id]),
        this.readiness.read(query.id),
        this.readiness.contentUpdatedAt(query.id),
        requireCategory(this.categories, product.categoryId),
        detachmentLineageOf(this.lineage, product),
      ]);
    const ownVisuals = new Map(own.map((entry) => [entry.variantId, entry.visuals]));
    const authors = await this.staffAuthors.identify([readiness?.readyBy ?? null]);
    return {
      ...product.snapshot(),
      // Le libellé RÉSOLU, jamais `null` : l'onglet n'a pas à connaître la règle
      // de repli (`les-declinaisons.md`, I3).
      variants: product.snapshot().variants.map((variant) => ({
        ...variant,
        internalLabel: product.variantInternalLabel(variant.id),
        customRecipe: variant.customRecipe ?? false,
        audience: variant.audience ?? null,
        ownVisuals: ownVisuals.get(variant.id) ?? NO_OWN_VISUALS,
      })),
      ...audienceView(product, category.audience),
      editorial,
      media,
      lineage,
      readiness:
        readiness === null
          ? null
          : {
              readyAt: readiness.readyAt.toISOString(),
              readyBy: readiness.readyBy,
              readyByName: authors.nameOf(readiness.readyBy),
            },
      readinessStale: await this.staleSince(query.id, readiness?.readyAt ?? null),
      // Les dates sortent en ISO ici, comme partout dans les vues : le port les
      // manipule en `Date` parce qu'il compare, la vue en chaînes parce qu'elle
      // voyage. `null` = le dépôt ne date aucun contenu (fiche supprimée entre
      // les deux lectures) : on le dit, on n'invente pas une date.
      contentUpdatedAt: contentUpdatedAt?.toISOString() ?? null,
    };
  }

  /**
   * Un fait de CONTENU a-t-il eu lieu depuis la signature ?
   *
   * On n'interroge le journal que s'il y a une signature, et on ne lit que
   * l'intervalle qui suit : sur une fiche signée hier, c'est zéro ligne ou
   * quelques-unes, pas l'historique. L'index `(subject_type, subject_id,
   * occurred_at)` couvre exactement cette requête.
   *
   * `since` est EXCLUSIF côté port, et c'est la bonne borne : un fait daté de
   * la milliseconde de la signature n'est pas postérieur à elle. C'est le même
   * choix que le `>=` de l'ancienne comparaison — déclarer ne touche pas au
   * contenu, donc une signature posée dans la même milliseconde qu'un
   * enregistrement reste valide.
   */
  private async staleSince(productId: string, readyAt: Date | null): Promise<boolean> {
    if (readyAt === null) {
      return false;
    }
    const facts = await this.journal.factsAbout(
      "product",
      productId,
      readyAt,
      new Date(this.clock.now()),
    );
    return facts.some((fact) => isContentFact(fact.type));
  }
}

/**
 * Une fiche inconnue : rendue `null` par {@link GetProductDetailHandler}, et
 * jamais rangée dans l'objet — une clé par identifiant demandé ne serait plus
 * bornée par le nombre de fiches.
 */
class UnknownProductDetail extends ProductNotFoundError {}
