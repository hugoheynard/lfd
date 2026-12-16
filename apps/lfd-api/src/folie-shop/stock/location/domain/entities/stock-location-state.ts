import { InvalidStockLocationNameError } from "../errors/location-errors.js";

export const STOCK_LOCATION_KINDS = [
  "warehouse",
  "shop",
  "online",
  "quarantine",
  "transit",
] as const;
export type StockLocationKind = (typeof STOCK_LOCATION_KINDS)[number];
export type StockStatus = "active" | "archived";

const NAME_MAX_LENGTH = 80;

/** Une adresse à plat. `founding` : celle de la naissance de l'emplacement, qui ne s'archive pas. */
export interface StockBinSnapshot {
  readonly id: string;
  readonly code: string;
  readonly founding: boolean;
  readonly status: StockStatus;
}

/** L'emplacement à plat : ce que l'adaptateur écrit, et ce dont il le reconstitue. */
export interface StockLocationSnapshot {
  readonly id: string;
  readonly kind: StockLocationKind;
  readonly name: string;
  /** L'entrepôt hôte d'un en-ligne ou d'une quarantaine ; `null` pour les autres. */
  readonly hostedInId: string | null;
  readonly status: StockStatus;
  readonly bins: readonly StockBinSnapshot[];
}

/** Ce que l'ouverture d'un emplacement à adresse de naissance demande. */
export interface PhysicalOpening {
  readonly id: string;
  readonly name: string;
  /** L'identifiant de l'adresse de naissance. */
  readonly binId: string;
}

/** L'adresse de naissance d'un emplacement. */
export function founding(id: string, code: string): StockBinSnapshot {
  return { id, code, founding: true, status: "active" };
}

/** @throws {InvalidStockLocationNameError} */
export function locationName(input: string): string {
  const name = input.trim();
  if (name.length === 0 || name.length > NAME_MAX_LENGTH) {
    throw new InvalidStockLocationNameError();
  }
  return name;
}
