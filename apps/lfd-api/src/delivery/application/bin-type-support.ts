import type { BinTypePayload } from "@lfd/backoffice-contracts";

import { BinType } from "../domain/entities/bin-type.js";
import {
  BinTypeNameTakenError,
  BinTypeNotFoundError,
} from "../domain/errors/delivery-bin-errors.js";
import type { BinTypeRepository } from "../domain/ports/bin-type.repository.js";

/**
 * Les gardes que plusieurs cas du catalogue des bacs partagent.
 */

/** @throws {BinTypeNotFoundError} */
export async function loadBinType(types: BinTypeRepository, id: string): Promise<BinType> {
  const binType = await types.load(id);
  if (binType === null) {
    throw new BinTypeNotFoundError(id);
  }
  return binType;
}

/**
 * Refuse d'écrire un type EN SERVICE dont le nom est déjà porté par un autre
 * type en service. Un type archivé ne compte pas : l'index partiel ne le voit
 * pas non plus.
 *
 * @throws {BinTypeNameTakenError}
 */
export async function ensureBinTypeNameFree(
  types: BinTypeRepository,
  binType: BinType,
): Promise<void> {
  if (!binType.inService) {
    return;
  }
  if (await types.activeNameTaken(binType.name, binType.id)) {
    throw new BinTypeNameTakenError(binType.name);
  }
}

/**
 * Un type de bac neuf, en service — la même construction pour l'ajout direct
 * et pour un format candidat mis en service (B-D2).
 *
 * @throws {InvalidBinTypeNameError} @throws {InvalidBinDimensionsError}
 * @throws {BinInnerExceedsOuterError} @throws {InvalidBinMaxStackError}
 */
export function declareBinType(payload: BinTypePayload, id: string, at: Date): BinType {
  return BinType.declare({ ...payload, id, at });
}

/**
 * Fait entrer le type au catalogue : nom libre, puis écriture. À appeler DANS
 * l'unité de travail de l'appelant, qui publie ensuite `BinTypeAddedEvent`.
 *
 * @throws {BinTypeNameTakenError}
 */
export async function enterBinCatalogue(types: BinTypeRepository, binType: BinType): Promise<void> {
  await ensureBinTypeNameFree(types, binType);
  await types.save(binType);
}
