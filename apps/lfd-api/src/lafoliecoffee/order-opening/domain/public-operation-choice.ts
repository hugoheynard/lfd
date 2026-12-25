import {
  PublicOperationRefusedError,
  type PublicOperationRefusal,
} from "./errors/public-operation-errors.js";

/** Ce que le choix « une opération seule » lit de l'opération désignée. */
export interface ChosenOperation {
  readonly name: string;
  readonly archived: boolean;
  /** Masquée par l'équipe — réversible, contrairement à l'archivage. */
  readonly hidden: boolean;
  /** Sa clientèle comprend les particuliers. */
  readonly reachesPublic: boolean;
}

/**
 * **L'opération montrée seule aux particuliers**, ou `null` : tout le catalogue.
 *
 * Choisir une opération qu'ils ne peuvent pas voir leur viderait la boutique :
 * le geste se refuse. Ses dates ne sont pas jugées — on la choisit avant qu'elle
 * soit annoncée.
 *
 * @throws {PublicOperationRefusedError} inconnue, archivée, masquée, ou réservée aux pros.
 */
export function publicOperationOf(
  key: string | null,
  operation: ChosenOperation | null,
): string | null {
  if (key === null) {
    return null;
  }
  const refusal = refusalOf(operation);
  if (refusal !== null) {
    throw new PublicOperationRefusedError(refusal, operation?.name ?? key);
  }
  return key;
}

function refusalOf(operation: ChosenOperation | null): PublicOperationRefusal | null {
  if (operation === null) {
    return "unknown";
  }
  if (operation.archived) {
    return "archived";
  }
  if (operation.hidden) {
    return "hidden";
  }
  return operation.reachesPublic ? null : "pro_only";
}
