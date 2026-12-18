import { InvalidThirdPartyAppListNameError } from "../errors/third-party-app-errors.js";

/** La place que la liste garde au nom (CHECK `third_party_apps_name_shape`). */
export const THIRD_PARTY_APP_LIST_NAME_MAX_LENGTH = 60;

/**
 * **Le nom d'une application tierce** : rogné, de 1 à 60 caractères. Sa
 * {@link ThirdPartyAppName.key | clé} est ce que la base compare
 * (`lower(btrim(name))`, index `third_party_apps_name_normalized_key`) :
 * « Uber Eats », « uber eats » et « Uber Eats  » sont la même application.
 */
export class ThirdPartyAppName {
  private constructor(readonly value: string) {}

  /** @throws {InvalidThirdPartyAppListNameError} nom vide ou trop long. */
  static of(raw: string): ThirdPartyAppName {
    const value = raw.trim();
    if (value === "") {
      throw new InvalidThirdPartyAppListNameError("nom vide");
    }
    if (value.length > THIRD_PARTY_APP_LIST_NAME_MAX_LENGTH) {
      throw new InvalidThirdPartyAppListNameError(
        `au plus ${String(THIRD_PARTY_APP_LIST_NAME_MAX_LENGTH)} caractères`,
      );
    }
    return new ThirdPartyAppName(value);
  }

  /** Ce qui fait l'égalité de deux noms : sans casse, rogné. */
  get key(): string {
    return normalizedAppNameKey(this.value);
  }
}

/** La clé d'un nom quelconque, telle que la base la calcule (`lower(btrim(name))`). */
export function normalizedAppNameKey(raw: string): string {
  return raw.trim().toLowerCase();
}
