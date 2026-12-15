import { assertOrderable, type SkuStanding } from "../../../shared/domain/orderable-skus.js";
import type { PurchasingStatus, Supplier } from "../../../supplier/domain/entities/supplier.js";
import {
  InvalidPackBarcodeError,
  InvalidPackContentError,
  InvalidPackReferenceError,
  SupplierPackArchivedError,
} from "../errors/supplier-pack-errors.js";

const REFERENCE_MAX_LENGTH = 64;
const BARCODE_SHAPE = /^\S{1,64}$/;
const LINES_MAX = 200;
const PIECES_MAX = 10_000;

/** Une ligne de contenu : un SKU et ses pièces. */
export interface PackLine {
  readonly sku: string;
  readonly pieces: number;
}

/** Le carton à plat : ce que l'adaptateur écrit, et ce dont il le reconstitue. */
export interface SupplierPackSnapshot {
  readonly id: string;
  readonly supplierId: string;
  readonly reference: string;
  readonly barcode: string | null;
  readonly status: PurchasingStatus;
  readonly lines: readonly PackLine[];
}

/** Ce qu'on déclare d'un carton. */
export interface PackDeclaration {
  readonly id: string;
  readonly supplier: Supplier;
  readonly reference: string;
  /** `null` ou vide : aucun. */
  readonly barcode: string | null;
  readonly lines: readonly PackLine[];
  /** Le catalogue, pour chaque SKU des lignes. */
  readonly standings: ReadonlyMap<string, SkuStanding>;
}

/**
 * **Un carton fournisseur** (`plan-stock.md`, § 4.2) : uni (un SKU) ou
 * assortiment (plusieurs tailles d'un modèle et d'une couleur).
 *
 * Son contenu ne change jamais, et ce n'est pas une règle vérifiée : aucune
 * méthode ne le touche, et la base refuse la réécriture de ses lignes. Un
 * carton déjà commandé dont le contenu changerait ferait lire à la réception
 * d'une commande passée un contenu qui n'était pas celui commandé ; un autre
 * contenu est donc un autre carton, et l'ancien s'archive.
 */
export class SupplierPack {
  private constructor(
    readonly id: string,
    readonly supplierId: string,
    readonly reference: string,
    readonly barcode: string | null,
    private currentStatus: PurchasingStatus,
    readonly lines: readonly PackLine[],
  ) {}

  /**
   * @throws {SupplierArchivedError} le fournisseur est archivé.
   * @throws {DomainError} une référence, un code-barres ou un contenu invalide.
   * @throws {UnknownSkuError | DiscontinuedSkuError} un SKU n'est pas commandable.
   */
  static declare(input: PackDeclaration): SupplierPack {
    input.supplier.assertActive();
    const lines = packLines(input.lines);
    assertOrderable(
      lines.map((line) => line.sku),
      input.standings,
    );
    return new SupplierPack(
      input.id,
      input.supplier.id,
      packReference(input.reference),
      packBarcode(input.barcode),
      "active",
      lines,
    );
  }

  /** Relit un carton rangé ; son contenu revalide. */
  static rehydrate(snapshot: SupplierPackSnapshot): SupplierPack {
    return new SupplierPack(
      snapshot.id,
      snapshot.supplierId,
      snapshot.reference,
      snapshot.barcode,
      snapshot.status,
      packLines(snapshot.lines),
    );
  }

  get status(): PurchasingStatus {
    return this.currentStatus;
  }

  /** Les pièces d'un carton, toutes lignes confondues. */
  get piecesPerPack(): number {
    return this.lines.reduce((sum, line) => sum + line.pieces, 0);
  }

  /** @returns `false` s'il est déjà archivé. */
  archive(): boolean {
    if (this.currentStatus === "archived") {
      return false;
    }
    this.currentStatus = "archived";
    return true;
  }

  /** @throws {SupplierPackArchivedError} un carton archivé ne se commande plus. */
  assertActive(): void {
    if (this.currentStatus !== "active") {
      throw new SupplierPackArchivedError(this.reference);
    }
  }

  toPersistence(): SupplierPackSnapshot {
    return {
      id: this.id,
      supplierId: this.supplierId,
      reference: this.reference,
      barcode: this.barcode,
      status: this.currentStatus,
      lines: this.lines,
    };
  }
}

function packReference(value: string): string {
  const reference = value.trim();
  if (reference.length === 0 || reference.length > REFERENCE_MAX_LENGTH) {
    throw new InvalidPackReferenceError();
  }
  return reference;
}

function packBarcode(value: string | null): string | null {
  const barcode = value?.trim() ?? "";
  if (barcode.length === 0) {
    return null;
  }
  if (!BARCODE_SHAPE.test(barcode)) {
    throw new InvalidPackBarcodeError();
  }
  return barcode;
}

function packLines(lines: readonly PackLine[]): readonly PackLine[] {
  if (lines.length === 0) {
    throw new InvalidPackContentError(
      "un carton contient au moins une ligne (un SKU et ses pièces).",
    );
  }
  if (lines.length > LINES_MAX) {
    throw new InvalidPackContentError(`un carton tient en ${LINES_MAX} lignes au plus.`);
  }
  const seen = new Set<string>();
  return lines.map((line) => {
    const sku = line.sku.trim();
    if (seen.has(sku)) {
      throw new InvalidPackContentError(
        `le SKU « ${sku} » y figure deux fois : réunissez ses pièces sur une ligne.`,
      );
    }
    seen.add(sku);
    if (!Number.isInteger(line.pieces) || line.pieces < 1 || line.pieces > PIECES_MAX) {
      throw new InvalidPackContentError(
        `« ${sku} » compte ${line.pieces} pièces ; écrivez un nombre entier de 1 à ${PIECES_MAX}.`,
      );
    }
    return { sku, pieces: line.pieces };
  });
}
