import {
  localizedText,
  sameLocalized,
  type LocalizedInput,
  type LocalizedText,
} from "../../../../shared/domain/localized-text.js";
import { textKey } from "../../../../shared/domain/text-key.js";
import type { ReferenceStatus } from "../../../../shared/domain/reference-status.js";
import {
  DuplicateMeasurementError,
  DuplicateSizeCodeError,
  EmptySizeChartError,
  SizeChartNotActiveError,
  SizeChartNotArchivedError,
  SizeChartNotFoundError,
  SizeCodeTakenError,
  UnknownSizeError,
} from "../errors/size-chart-errors.js";
import { Measurement } from "../value-objects/measurement.js";
import { SizeCode } from "../value-objects/size-code.js";
import { sizeOrderOf } from "../services/size-order.js";
import { newSize, sameMeasurements, type NewSize, type Size } from "./size.js";

export type { NewSize };
import type { SizeChartSnapshot } from "./size-chart-snapshot.js";

/**
 * **La grille de tailles** — l'échelle d'un vêtement (`plan-catalogue.md`, § 5.1).
 *
 * Elle porte l'ORDRE de ses tailles (c'est lui que la boutique affiche) et le
 * guide des mesures de chacune. Aucune taille ne sort jamais de la grille :
 * une taille retirée garde son sens pour les déclinaisons qui l'utilisent, et
 * son code reste pris.
 *
 * Une grille archivée ne se modifie plus ; elle se restaure, ou se supprime.
 */
export class SizeChart {
  private constructor(
    readonly id: string,
    private currentName: LocalizedText,
    private currentStatus: ReferenceStatus,
    private currentSizes: readonly Size[],
  ) {}

  /**
   * @throws {InvalidLocalizedTextError} un nom sans français.
   * @throws {EmptySizeChartError} aucune taille.
   * @throws {DuplicateSizeCodeError} deux fois le même code, casse comprise.
   */
  static declare(input: {
    readonly id: string;
    readonly name: LocalizedInput;
    readonly sizes: readonly NewSize[];
  }): SizeChart {
    const name = localizedText("nom de la grille", input.name);
    if (input.sizes.length === 0) {
      throw new EmptySizeChartError();
    }
    const sizes: Size[] = [];
    for (const raw of input.sizes) {
      const size = newSize(raw);
      if (sizes.some((existing) => existing.code.sameAs(size.code))) {
        throw new DuplicateSizeCodeError(size.code.value);
      }
      sizes.push(size);
    }
    return new SizeChart(input.id, name, "active", sizes);
  }

  /** Relit une grille rangée ; ses value objects revalident. */
  static rehydrate(snapshot: SizeChartSnapshot): SizeChart {
    const sizes = snapshot.sizes.map((size) => ({
      id: size.id,
      code: SizeCode.of(size.code),
      label: size.label,
      retired: size.retired,
      measurements: size.measurements.map((m) => Measurement.of(m.name, m.minMm, m.maxMm)),
    }));
    return new SizeChart(snapshot.id, snapshot.name, snapshot.status, sizes);
  }

  get name(): LocalizedText {
    return this.currentName;
  }

  get status(): ReferenceStatus {
    return this.currentStatus;
  }

  get sizes(): readonly Size[] {
    return this.currentSizes;
  }

  /** Les codes, dans l'ordre de la grille. */
  get codes(): readonly string[] {
    return this.currentSizes.map((size) => size.code.value);
  }

  /** @returns `false` si le nom est déjà celui-là : rien à écrire, rien à journaliser. */
  rename(name: LocalizedInput): boolean {
    this.assertActive();
    const next = localizedText("nom de la grille", name);
    if (sameLocalized(next, this.currentName)) {
      return false;
    }
    this.currentName = next;
    return true;
  }

  /**
   * Ajoute une taille, à la fin ou juste après `after`.
   *
   * @throws {SizeCodeTakenError} le code est déjà dans la grille, même retiré.
   * @throws {UnknownSizeError} `after` ne désigne aucune taille.
   */
  addSize(input: NewSize, after?: string): void {
    this.assertActive();
    const size = newSize(input);
    const holder = this.currentSizes.find((existing) => existing.code.sameAs(size.code));
    if (holder !== undefined) {
      throw new SizeCodeTakenError(this.currentName.fr, holder.code.value, holder.retired);
    }
    const sizes = [...this.currentSizes];
    const at = after === undefined ? sizes.length : this.indexOf(after) + 1;
    sizes.splice(at, 0, size);
    this.currentSizes = sizes;
  }

  /**
   * Range les tailles dans l'ordre donné — **toutes**, retirées comprises.
   *
   * Une permutation de la grille entière, et non des seules tailles actives :
   * une taille retirée garde sa place pour les déclinaisons qui l'affichent
   * encore, et un ordre partiel laisserait à deviner où la ranger.
   *
   * @returns `false` si l'ordre est déjà celui-là.
   * @throws {SizeOrderNotAPermutationError} une taille manque, est inconnue ou en double.
   */
  reorder(codes: readonly string[]): boolean {
    this.assertActive();
    const ordered = sizeOrderOf(this.currentSizes, codes);
    if (ordered.every((size, index) => size === this.currentSizes[index])) {
      return false;
    }
    this.currentSizes = ordered;
    return true;
  }

  /** @returns `false` si elle l'était déjà. */
  retireSize(code: string): boolean {
    return this.setRetired(code, true);
  }

  /** @returns `false` si elle ne l'était pas. */
  restoreSize(code: string): boolean {
    return this.setRetired(code, false);
  }

  /**
   * Remplace le guide des mesures d'une taille. Une liste vide efface le guide.
   *
   * @returns `false` si le guide est déjà celui-là.
   * @throws {DuplicateMeasurementError} deux mesures du même nom français, aux
   *   accents et à la casse près (`textKey`).
   */
  setMeasurements(code: string, measurements: readonly Measurement[]): boolean {
    this.assertActive();
    const seen = new Set<string>();
    for (const measurement of measurements) {
      const key = textKey(measurement.name.fr);
      if (seen.has(key)) {
        throw new DuplicateMeasurementError(measurement.name.fr);
      }
      seen.add(key);
    }
    const current = this.currentSizes[this.indexOf(code)]?.measurements ?? [];
    if (sameMeasurements(current, measurements)) {
      return false;
    }
    this.replace(code, (size) => ({ ...size, measurements: [...measurements] }));
    return true;
  }

  /** @returns `false` si elle l'était déjà. */
  archive(): boolean {
    if (this.currentStatus === "archived") {
      return false;
    }
    this.assertActive();
    this.currentStatus = "archived";
    return true;
  }

  /** Remet une grille archivée en service. @returns `false` si elle l'était déjà. */
  restore(): boolean {
    if (this.currentStatus === "active") {
      return false;
    }
    this.assertArchived();
    this.currentStatus = "active";
    return true;
  }

  /**
   * La sort de tous les écrans ; la ligne reste, le journal la garde.
   *
   * @throws {SizeChartNotArchivedError} une grille en service : elle s'archive d'abord.
   */
  delete(): void {
    this.assertArchived();
    this.currentStatus = "deleted";
  }

  toPersistence(): SizeChartSnapshot {
    return {
      id: this.id,
      name: this.currentName,
      status: this.currentStatus,
      sizes: this.currentSizes.map((size) => ({
        id: size.id,
        code: size.code.value,
        label: size.label,
        retired: size.retired,
        measurements: size.measurements.map((m) => ({
          name: m.name,
          minMm: m.minMm,
          maxMm: m.maxMm,
        })),
      })),
    };
  }

  private setRetired(code: string, retired: boolean): boolean {
    this.assertActive();
    if (this.currentSizes[this.indexOf(code)]?.retired === retired) {
      return false;
    }
    this.replace(code, (size) => ({ ...size, retired }));
    return true;
  }

  private replace(code: string, change: (size: Size) => Size): void {
    const index = this.indexOf(code);
    this.currentSizes = this.currentSizes.map((size, at) => (at === index ? change(size) : size));
  }

  /** @throws {UnknownSizeError} */
  private indexOf(code: string): number {
    const key = SizeCode.keyOf(code);
    const index = this.currentSizes.findIndex((size) => size.code.key === key);
    if (index < 0) {
      throw new UnknownSizeError(this.currentName.fr, code);
    }
    return index;
  }

  private assertActive(): void {
    this.assertNotDeleted();
    if (this.currentStatus !== "active") {
      throw new SizeChartNotActiveError(this.currentName.fr);
    }
  }

  private assertArchived(): void {
    this.assertNotDeleted();
    if (this.currentStatus !== "archived") {
      throw new SizeChartNotArchivedError(this.currentName.fr);
    }
  }

  /** Une grille supprimée n'existe plus pour personne : aucun geste ne l'atteint. */
  private assertNotDeleted(): void {
    if (this.currentStatus === "deleted") {
      throw new SizeChartNotFoundError(this.id);
    }
  }
}
