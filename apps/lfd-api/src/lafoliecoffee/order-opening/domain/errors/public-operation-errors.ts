import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/** Pourquoi une opération ne peut pas être montrée seule aux particuliers. */
export type PublicOperationRefusal = "unknown" | "archived" | "hidden" | "pro_only";

const PHRASES: Readonly<Record<PublicOperationRefusal, (name: string) => string>> = {
  unknown: (name) =>
    `Aucune opération ne porte la clé « ${name} ». Rechargez la page et choisissez une opération de la liste, ou « tout le catalogue ».`,
  archived: (name) =>
    `L'opération « ${name} » est archivée : elle ne peut plus être montrée aux particuliers. Choisissez-en une autre, ou « tout le catalogue ».`,
  hidden: (name) =>
    `L'opération « ${name} » est masquée : les particuliers ne verraient rien. Affichez-la dans Opérations, puis choisissez-la de nouveau.`,
  pro_only: (name) =>
    `L'opération « ${name} » est réservée aux professionnels : les particuliers ne verraient rien. Ouvrez-la aux particuliers dans Opérations, puis choisissez-la de nouveau.`,
};

/**
 * L'opération choisie ne peut pas être montrée seule aux particuliers (**409**).
 * Le code dit le cas : `order_opening.public_operation_<refusal>`.
 */
export class PublicOperationRefusedError extends BusinessError {
  constructor(
    readonly refusal: PublicOperationRefusal,
    readonly operation: string,
  ) {
    super(`order_opening.public_operation_${refusal}`, PHRASES[refusal](operation));
  }
}
