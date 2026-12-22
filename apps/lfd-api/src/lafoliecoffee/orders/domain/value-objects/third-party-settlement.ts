import {
  InvalidThirdPartyAppNameError,
  InvalidThirdPartyOrderReferenceError,
} from "../errors/third-party-settlement-errors.js";

/** La place que la commande garde au nom de l'application (CHECK `orders_third_party_shape`). */
export const THIRD_PARTY_APP_NAME_MAX_LENGTH = 60;

/** La place que la commande garde à la référence de l'application. */
export const THIRD_PARTY_ORDER_REFERENCE_MAX_LENGTH = 80;

/**
 * **Le règlement par une application tierce** : quelle application, et sous
 * quelle référence elle connaît la commande
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 8.2).
 *
 * - `appId` — l'application choisie dans la liste réglable, `null` pour
 *   « Autre » ; opaque, sans clé étrangère : une application archivée reste
 *   lisible sur la commande ;
 * - `appName` — la copie de son nom à la passation (ou le nom libre
 *   d'« Autre »), rogné, de 1 à 60 caractères ;
 * - `orderReference` — facultative, rognée, 80 caractères au plus ; un blanc
 *   vaut `null` : une référence vide serait figée vide en base et ne se
 *   compléterait plus.
 *
 * Image en base : le CHECK `orders_third_party_shape`.
 */
export class ThirdPartySettlement {
  private constructor(
    readonly appId: string | null,
    readonly appName: string,
    readonly orderReference: string | null,
  ) {}

  /**
   * @throws {InvalidThirdPartyAppNameError} nom vide ou trop long.
   * @throws {InvalidThirdPartyOrderReferenceError} référence trop longue.
   */
  static of(input: {
    readonly appId: string | null;
    readonly appName: string;
    readonly orderReference: string | null;
  }): ThirdPartySettlement {
    const appId = input.appId === null || input.appId.trim() === "" ? null : input.appId.trim();
    return new ThirdPartySettlement(
      appId,
      appNameOf(input.appName),
      ThirdPartySettlement.referenceOf(input.orderReference),
    );
  }

  /**
   * Une référence saisie : rognée, `null` si blanche.
   *
   * @throws {InvalidThirdPartyOrderReferenceError} trop longue.
   */
  static referenceOf(raw: string | null): string | null {
    const value = (raw ?? "").trim();
    if (value === "") {
      return null;
    }
    if (value.length > THIRD_PARTY_ORDER_REFERENCE_MAX_LENGTH) {
      throw new InvalidThirdPartyOrderReferenceError(
        `au plus ${String(THIRD_PARTY_ORDER_REFERENCE_MAX_LENGTH)} caractères`,
      );
    }
    return value;
  }
}

function appNameOf(raw: string): string {
  const value = raw.trim();
  if (value === "") {
    throw new InvalidThirdPartyAppNameError("nom vide");
  }
  if (value.length > THIRD_PARTY_APP_NAME_MAX_LENGTH) {
    throw new InvalidThirdPartyAppNameError(
      `au plus ${String(THIRD_PARTY_APP_NAME_MAX_LENGTH)} caractères`,
    );
  }
  return value;
}
