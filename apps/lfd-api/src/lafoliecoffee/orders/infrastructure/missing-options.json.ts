import { missingOptionsFrom } from "../../../packing/channels/commerce/index.js";
import type { MissingOption } from "../domain/entities/order-shortfall.js";

/**
 * Le champ `missingOptions` des lignes `jsonb` du manque, de la décision et du
 * reliquat. Absent de la colonne quand le coliseur n'a rien dit : une ligne
 * écrite sans lui se relit telle quelle.
 */
export function missingOptionsField(options: readonly MissingOption[] | undefined): {
  missingOptions?: { groupName: string; choiceLabel: string; quantity: number }[];
} {
  return options === undefined
    ? {}
    : {
        missingOptions: options.map(({ groupName, choiceLabel, quantity }) => ({
          groupName,
          choiceLabel,
          quantity,
        })),
      };
}

/** Relit le champ ; `null` : la colonne a été écrite hors de l'application. */
export function missingOptionsRead(
  raw: unknown,
): { readonly missingOptions?: readonly MissingOption[] } | null {
  if (raw === undefined) {
    return {};
  }
  const missingOptions = missingOptionsFrom(raw);
  return missingOptions === null ? null : { missingOptions };
}
