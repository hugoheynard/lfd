import {
  ArchivedHostError,
  BinCodeTakenError,
  BinHoldsStockError,
  BinsNotAllowedError,
  FoundingBinArchiveError,
  InvalidHostError,
  OnlineAlreadyHostedError,
  StockBinNotFoundError,
  StockLocationAwaitsTransfersError,
  StockLocationHoldsStockError,
  StockLocationHostsActiveError,
  StockLocationNotActiveError,
  StockLocationPreorderedError,
  TransitArchiveError,
} from "../errors/location-errors.js";
import { binCode, FOUNDING_BIN_CODES } from "../value-objects/bin-code.js";
import {
  founding,
  locationName,
  type PhysicalOpening,
  type StockBinSnapshot,
  type StockLocationKind,
  type StockLocationSnapshot,
  type StockStatus,
} from "./stock-location-state.js";

export { STOCK_LOCATION_KINDS } from "./stock-location-state.js";
export type {
  PhysicalOpening,
  StockBinSnapshot,
  StockLocationKind,
  StockLocationSnapshot,
  StockStatus,
} from "./stock-location-state.js";

/** Ce qu'il faut savoir du stock pour archiver un emplacement, lu par le geste. */
export interface LocationOccupancyFacts {
  readonly holdsStock: boolean;
  /** Les noms des emplacements actifs qu'il héberge. */
  readonly activeHosted: readonly string[];
  /** Les numéros des transferts préparés ou en route vers lui. */
  readonly incomingTransfers: readonly string[];
  /** Les SKU ouverts en précommande ici ; absent : aucun. Seul un en-ligne peut en avoir. */
  readonly preorderedSkus?: readonly string[];
}

/** Ce qu'il faut savoir pour rouvrir un emplacement, lu par le geste. */
export interface ReopeningFacts {
  /** L'entrepôt qui l'héberge ; `null` pour un emplacement qui n'en a pas. */
  readonly host: StockLocation | null;
  /** Son entrepôt héberge déjà un autre en-ligne en service. */
  readonly onlineTaken: boolean;
}

/**
 * **Un emplacement** du stock (`plan-stock.md`, § 5.1–5.2) : un entrepôt, une
 * boutique, l'en-ligne qu'un entrepôt héberge, la quarantaine d'un entrepôt,
 * ou le transit.
 *
 * Les adresses sont dans l'agrégat : leur unicité de code et l'adresse de
 * naissance sont des règles de l'emplacement. Un emplacement physique naît
 * avec `GENERAL`, la quarantaine avec `QUARANTAINE`, le transit avec son
 * unique `TRANSIT` ; l'en-ligne n'a pas d'adresse à lui et range ses pièces
 * sur celles de son entrepôt.
 *
 * Ce qu'il ne voit pas d'ici — le stock posé, l'unicité du transit et de
 * l'en-ligne d'un entrepôt — lui est dit par le geste, et la base tient le
 * dernier mot.
 */
export class StockLocation {
  private constructor(
    readonly id: string,
    readonly kind: StockLocationKind,
    private currentName: string,
    readonly hostedInId: string | null,
    private currentStatus: StockStatus,
    private readonly currentBins: StockBinSnapshot[],
  ) {}

  static openWarehouse(input: PhysicalOpening): StockLocation {
    return StockLocation.physical("warehouse", input);
  }

  static openShop(input: PhysicalOpening): StockLocation {
    return StockLocation.physical("shop", input);
  }

  /** @throws {InvalidHostError} l'hôte n'est pas un entrepôt en service. */
  static openOnline(input: {
    readonly id: string;
    readonly name: string;
    readonly host: StockLocation;
  }): StockLocation {
    assertHost(input.host);
    return new StockLocation(
      input.id,
      "online",
      locationName(input.name),
      input.host.id,
      "active",
      [],
    );
  }

  /** @throws {InvalidHostError} l'hôte n'est pas un entrepôt en service. */
  static openQuarantine(input: PhysicalOpening & { readonly host: StockLocation }): StockLocation {
    assertHost(input.host);
    return new StockLocation(
      input.id,
      "quarantine",
      locationName(input.name),
      input.host.id,
      "active",
      [founding(input.binId, FOUNDING_BIN_CODES.quarantine)],
    );
  }

  static openTransit(input: PhysicalOpening): StockLocation {
    return new StockLocation(input.id, "transit", locationName(input.name), null, "active", [
      founding(input.binId, FOUNDING_BIN_CODES.transit),
    ]);
  }

  /** Relit un emplacement rangé ; les codes d'adresse revalident. */
  static rehydrate(snapshot: StockLocationSnapshot): StockLocation {
    return new StockLocation(
      snapshot.id,
      snapshot.kind,
      snapshot.name,
      snapshot.hostedInId,
      snapshot.status,
      snapshot.bins.map((bin) => ({ ...bin, code: binCode(bin.code) })),
    );
  }

  private static physical(kind: "warehouse" | "shop", input: PhysicalOpening): StockLocation {
    return new StockLocation(input.id, kind, locationName(input.name), null, "active", [
      founding(input.binId, FOUNDING_BIN_CODES.general),
    ]);
  }

  get name(): string {
    return this.currentName;
  }

  get status(): StockStatus {
    return this.currentStatus;
  }

  get bins(): readonly StockBinSnapshot[] {
    return this.currentBins;
  }

  /** Vrai si cet emplacement est hébergé par `other` (un en-ligne ou une quarantaine et son entrepôt). */
  isHostedBy(other: StockLocation): boolean {
    return this.hostedInId === other.id;
  }

  /**
   * Ajoute une adresse.
   *
   * @throws {BinsNotAllowedError} un en-ligne ou le transit.
   * @throws {BinCodeTakenError} le code est déjà une adresse de l'emplacement, archivée comprise.
   */
  addBin(id: string, code: string): void {
    this.assertActive();
    this.assertOwnsBins();
    const normalized = binCode(code);
    if (this.currentBins.some((bin) => bin.code === normalized)) {
      throw new BinCodeTakenError(this.name, normalized);
    }
    this.currentBins.push({ id, code: normalized, founding: false, status: "active" });
  }

  /**
   * Archive une adresse vide. @returns `false` si elle l'était déjà.
   *
   * @param holdsStock lu par le geste : des pièces, de cet emplacement ou de
   *        l'en-ligne qu'il héberge, sont posées sur cette adresse.
   */
  archiveBin(binId: string, holdsStock: boolean): boolean {
    const index = this.currentBins.findIndex((candidate) => candidate.id === binId);
    const bin = this.currentBins[index];
    if (bin === undefined) {
      throw new StockBinNotFoundError(this.name, binId);
    }
    if (bin.status === "archived") {
      return false;
    }
    if (bin.founding) {
      throw new FoundingBinArchiveError(this.name, bin.code);
    }
    if (holdsStock) {
      throw new BinHoldsStockError(this.name, bin.code);
    }
    this.currentBins[index] = { ...bin, status: "archived" };
    return true;
  }

  /**
   * Archive l'emplacement. @returns `false` s'il l'était déjà.
   *
   * @throws {TransitArchiveError} le transit ne s'archive pas.
   * @throws {StockLocationHoldsStockError} du physique ou des réservations.
   * @throws {StockLocationHostsActiveError} un entrepôt qui héberge un en-ligne ou une quarantaine actifs.
   * @throws {StockLocationAwaitsTransfersError} des pièces sont en chemin : elles n'auraient plus où entrer.
   * @throws {StockLocationPreorderedError} des précommandes y seraient servies.
   */
  archive(facts: LocationOccupancyFacts): boolean {
    if (this.currentStatus === "archived") {
      return false;
    }
    if (this.kind === "transit") {
      throw new TransitArchiveError();
    }
    if (facts.holdsStock) {
      throw new StockLocationHoldsStockError(this.name);
    }
    if (facts.activeHosted.length > 0) {
      throw new StockLocationHostsActiveError(this.name, facts.activeHosted);
    }
    if (facts.incomingTransfers.length > 0) {
      throw new StockLocationAwaitsTransfersError(this.name, facts.incomingTransfers);
    }
    if (facts.preorderedSkus !== undefined && facts.preorderedSkus.length > 0) {
      throw new StockLocationPreorderedError(this.name, facts.preorderedSkus);
    }
    this.currentStatus = "archived";
    return true;
  }

  /**
   * Change son nom. @returns `false` s'il le portait déjà.
   *
   * @throws {StockLocationNotActiveError} un emplacement archivé se rouvre d'abord.
   */
  rename(input: string): boolean {
    this.assertActive();
    const name = locationName(input);
    if (name === this.currentName) {
      return false;
    }
    this.currentName = name;
    return true;
  }

  /**
   * Remet l'emplacement en service. @returns `false` s'il l'était déjà.
   *
   * @throws {ArchivedHostError} l'entrepôt qui l'héberge est archivé.
   * @throws {OnlineAlreadyHostedError} son entrepôt a ouvert un autre en-ligne entre-temps.
   */
  reopen({ host, onlineTaken }: ReopeningFacts): boolean {
    if (this.currentStatus === "active") {
      return false;
    }
    if (host !== null && host.status !== "active") {
      throw new ArchivedHostError(this.name, host.name);
    }
    if (host !== null && onlineTaken) {
      throw new OnlineAlreadyHostedError(host.name);
    }
    this.currentStatus = "active";
    return true;
  }

  /**
   * Remet une adresse en service, et rend son code ; `null` si elle l'était
   * déjà. Son code ne peut pas avoir été repris : {@link addBin} refuse celui
   * d'une adresse archivée.
   *
   * @throws {StockLocationNotActiveError} l'emplacement lui-même est archivé.
   */
  reopenBin(binId: string): string | null {
    this.assertActive();
    const index = this.currentBins.findIndex((candidate) => candidate.id === binId);
    const bin = this.currentBins[index];
    if (bin === undefined) {
      throw new StockBinNotFoundError(this.name, binId);
    }
    if (bin.status === "active") {
      return null;
    }
    this.currentBins[index] = { ...bin, status: "active" };
    return bin.code;
  }

  /**
   * Refuse une adresse sur laquelle cet emplacement ne peut pas tenir de
   * pièces : la sienne et active, ou, pour l'en-ligne, une adresse active de
   * son entrepôt (`host`).
   *
   * @throws {StockLocationNotActiveError} l'emplacement est archivé.
   * @throws {StockBinNotFoundError} l'adresse n'est pas la sienne, ou est archivée.
   */
  assertHolds(binId: string, host: StockLocation | null): void {
    this.assertActive();
    const owner = this.kind === "online" && host !== null && this.isHostedBy(host) ? host : this;
    const bin = owner.currentBins.find((candidate) => candidate.id === binId);
    if (bin === undefined || bin.status !== "active") {
      throw new StockBinNotFoundError(this.name, binId);
    }
  }

  /**
   * Refuse une adresse qui n'est pas la sienne, en service ou non : de quoi
   * citer un lieu sans y poser de pièce (une revalorisation).
   *
   * @throws {StockBinNotFoundError}
   */
  assertOwns(binId: string): void {
    if (!this.currentBins.some((bin) => bin.id === binId)) {
      throw new StockBinNotFoundError(this.name, binId);
    }
  }

  toPersistence(): StockLocationSnapshot {
    return {
      id: this.id,
      kind: this.kind,
      name: this.name,
      hostedInId: this.hostedInId,
      status: this.currentStatus,
      bins: [...this.currentBins],
    };
  }

  private assertActive(): void {
    if (this.currentStatus !== "active") {
      throw new StockLocationNotActiveError(this.name);
    }
  }

  private assertOwnsBins(): void {
    if (this.kind === "online") {
      throw new BinsNotAllowedError(
        this.name,
        "range ses pièces sur les adresses de son entrepôt : ajoutez l'adresse à l'entrepôt.",
      );
    }
    if (this.kind === "transit") {
      throw new BinsNotAllowedError(
        this.name,
        "n'a qu'une adresse, TRANSIT, et n'en prend pas d'autre.",
      );
    }
  }
}

function assertHost(host: StockLocation): void {
  if (host.kind !== "warehouse" || host.status !== "active") {
    throw new InvalidHostError(host.name);
  }
}
