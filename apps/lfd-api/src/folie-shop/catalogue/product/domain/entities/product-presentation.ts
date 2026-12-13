import { ModelSizeInUseError } from "../errors/garment-errors.js";
import { ColourNotOnProductError } from "../errors/media-errors.js";
import type { SizeChartFacts } from "../ports/product-axis-sources.js";
import { CareInstructions } from "../value-objects/care-instructions.js";
import type { Composition } from "../value-objects/composition.js";
import { ModelWearing, type Fit } from "../value-objects/fit.js";
import type { Traceability } from "../value-objects/traceability.js";
import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import type { ProductionReference } from "../value-objects/references.js";
import type { ProductAxes } from "./product-axes.js";
import { ProductGalleries } from "./product-galleries.js";
import type { ProductSnapshot } from "./product-snapshot.js";
import { same } from "./variant-details.js";

/** **La fiche textile** (`plan-catalogue.md`, § 5.4, § 5.5) : ce que l'étiquette dit. */
export interface GarmentSheet {
  /** `null` : pas encore dite ; la publication l'exigera si le gabarit le veut (§ 5.6). */
  readonly composition: Composition | null;
  readonly care: CareInstructions;
  /** `null` : rien de dit (§ 9.5, facultative). */
  readonly traceability: Traceability | null;
}

/** **La coupe** et ce que porte le mannequin ; chacun facultatif. */
export interface Fitting {
  readonly fit: Fit | null;
  readonly model: ModelWearing | null;
}

export const NO_GARMENT: GarmentSheet = {
  composition: null,
  care: CareInstructions.NONE,
  traceability: null,
};

export const NO_FITTING: Fitting = { fit: null, model: null };

/** Ce que le mannequin porte, tel que saisi : la taille se juge contre la grille du produit. */
export interface ModelWearingInput {
  readonly sizeId: string;
  readonly heightCm: number;
}

/**
 * L'état que le produit garde pour sa présentation. Mutable, et seulement
 * par {@link ProductPresentation} : le produit le tient, le délégué le change.
 */
export interface PresentationState {
  productionReference: ProductionReference | null;
  garment: GarmentSheet;
  fitting: Fitting;
  galleries: ProductGalleries;
}

/** Celui de qui la présentation dépend : le produit, ses axes, son nom, son état. */
export interface PresentationOwner {
  readonly axes: ProductAxes;
  readonly name: LocalizedText;
  /** @throws {ProductArchivedError | ProductNotFoundError} */
  assertEditable(): void;
}

/** La présentation d'un brouillon neuf : rien de dit. */
export function emptyPresentation(): PresentationState {
  return {
    productionReference: null,
    garment: NO_GARMENT,
    fitting: NO_FITTING,
    galleries: ProductGalleries.EMPTY,
  };
}

/** La présentation d'un produit relu. */
export function presentationOf(snapshot: ProductSnapshot): PresentationState {
  const { productionReference, garment, fitting, galleries } = snapshot;
  return { productionReference, garment, fitting, galleries };
}

/**
 * **Ce que le produit dit de lui hors de ses déclinaisons**
 * (`plan-catalogue.md`, § 5.4, § 5.5, § 5.8) : la référence de son modèle,
 * sa fiche textile, sa coupe, ses galeries. Le délégué du produit, comme
 * `VariantDetails` : chaque geste vérifie d'abord que le produit se modifie
 * encore (un archivé se restaure d'abord, un supprimé n'existe plus), puis
 * rend `false` quand rien ne change — un geste rejoué n'écrit rien et ne
 * journalise rien.
 */
export class ProductPresentation {
  constructor(
    private readonly state: PresentationState,
    private readonly owner: PresentationOwner,
  ) {}

  /** Pour ce que la Folie Shop produit ; `null` : aucune. */
  get productionReference(): ProductionReference | null {
    return this.state.productionReference;
  }
  get garment(): GarmentSheet {
    return this.state.garment;
  }
  get fitting(): Fitting {
    return this.state.fitting;
  }
  /** Galeries de couleurs retirées de l'axe comprises (§ 5.8). */
  get galleries(): ProductGalleries {
    return this.state.galleries;
  }

  /** @returns `false` si c'est déjà la sienne ; `null` efface. */
  setProductionReference(reference: ProductionReference | null): boolean {
    this.owner.assertEditable();
    if (same(this.state.productionReference, reference)) {
      return false;
    }
    this.state.productionReference = reference;
    return true;
  }

  setGarment(sheet: GarmentSheet): boolean {
    this.owner.assertEditable();
    const current = this.state.garment;
    if (
      same(sheet.composition, current.composition) &&
      sheet.care.equals(current.care) &&
      same(sheet.traceability, current.traceability)
    ) {
      return false;
    }
    this.state.garment = sheet;
    return true;
  }

  /**
   * @param chart la grille du produit, lue par le geste ; une autre grille
   *   vaut comme aucune : le mannequin ne porte qu'une taille du produit.
   * @throws {ModelSizeNotUsableError | InvalidModelHeightError}
   */
  setFit(fit: Fit | null, model: ModelWearingInput | null, chart: SizeChartFacts | null): boolean {
    this.owner.assertEditable();
    const ownChart = chart !== null && chart.id === this.owner.axes.sizeChartId ? chart : null;
    const current = this.state.fitting;
    // Le mannequin déjà posé, renvoyé tel quel, ne se rejuge pas : sa taille a pu
    // être retirée de la grille depuis, et changer la seule coupe ne doit pas
    // obliger à choisir une autre taille.
    const kept =
      model !== null &&
      current.model !== null &&
      current.model.sizeId === model.sizeId &&
      current.model.heightCm === model.heightCm;
    const wearing =
      model === null
        ? null
        : kept
          ? current.model
          : ModelWearing.of(model.sizeId, model.heightCm, ownChart);
    if (fit === current.fit && same(wearing, current.model)) {
      return false;
    }
    this.state.fitting = { fit, model: wearing };
    return true;
  }

  /** @throws {DuplicateImageError | InvalidImageReferenceError} */
  setGallery(urls: readonly string[]): boolean {
    this.owner.assertEditable();
    return this.replaceGalleries(this.state.galleries.withGeneral(urls));
  }

  /**
   * La galerie d'une couleur de l'axe ; vide, elle la retire.
   *
   * @param colourName son nom, pour le refus.
   * @throws {ColourNotOnProductError} une couleur hors de l'axe du produit.
   * @throws {DuplicateImageError | InvalidImageReferenceError}
   */
  setColourMedia(colourId: string, urls: readonly string[], colourName: string): boolean {
    this.owner.assertEditable();
    if (!this.owner.axes.colourIds.includes(colourId)) {
      throw new ColourNotOnProductError(colourName, this.owner.name.fr);
    }
    return this.replaceGalleries(this.state.galleries.withColour(colourId, urls));
  }

  /**
   * Le remplacement d'une image par la médiathèque : il vaut aussi pour un
   * produit archivé, qui porte encore ses images et se restaure avec elles.
   *
   * @returns `false` si aucune galerie ne montrait `from`.
   */
  repoint(from: string, to: string): boolean {
    return this.replaceGalleries(this.state.galleries.repointed(from, to));
  }

  /**
   * Le mannequin porte une taille de la grille actuelle : en changer
   * laisserait cette taille sans grille.
   *
   * @throws {ModelSizeInUseError}
   */
  assertChartChange(nextChartId: string | null): void {
    const changes = nextChartId !== this.owner.axes.sizeChartId;
    if (changes && this.state.fitting.model !== null) {
      throw new ModelSizeInUseError(this.owner.name.fr);
    }
  }

  private replaceGalleries(next: ProductGalleries | null): boolean {
    if (next === null) {
      return false;
    }
    this.state.galleries = next;
    return true;
  }
}
