import { referenceFrom } from "../../../../../platform/id/reference.js";
import { ProductCodeExhaustedError } from "../errors/product-errors.js";
import type { ProductCodeAvailability } from "../ports/product-code-availability.js";

/**
 * **Le SKU d'une déclinaison** (`plan-catalogue.md`, § 5.4) : `FS-K7M3QT-M-03`.
 *
 * - `FS` dit l'application ; `K7M3QT`, la **racine du produit**, dérivée de son
 *   identifiant dans l'alphabet sans caractères ambigus de la plateforme
 *   (`referenceFrom`) : elle se dicte ;
 * - `M`, le **code de la taille**, s'il y en a une : il ne change jamais dans
 *   sa grille, le SKU ne peut donc pas mentir dessus ;
 * - `03`, le **rang de création** de la déclinaison dans son produit.
 *
 * Ni la couleur ni le format n'y entrent : leurs noms se modifient, et un
 * SKU figé qui affirmerait « NOIR » d'une couleur renommée tromperait celui
 * qui le lit (la leçon du référentiel du café, qui a choisi l'opaque pour la
 * même raison). Le rang distingue les déclinaisons de même taille.
 *
 * Unicité structurelle : la racine est unique en base, le rang l'est dans le
 * produit (une déclinaison n'est jamais détruite, le rang suivant n'a jamais
 * servi). L'index unique de `variant.sku` reste le dernier mot.
 */
export function variantSku(productCode: string, sequence: number, sizeCode: string | null): string {
  const size = sizeCode === null ? "" : skuSegment(sizeCode);
  const rank = String(sequence).padStart(SEQUENCE_DIGITS, "0");
  return size === "" ? `${productCode}-${rank}` : `${productCode}-${size}-${rank}`;
}

/** Le préfixe de l'application dans tout SKU de la Folie Shop. */
export const PRODUCT_CODE_PREFIX = "FS";

const SEQUENCE_DIGITS = 2;

/** Au-delà, une collision de racine trahit un générateur d'identifiants cassé. */
const MAX_CODE_ATTEMPTS = 9;

/**
 * La première racine libre pour un produit neuf : `FS-K7M3QT`, puis
 * `FS-K7M3QT2`, `FS-K7M3QT3`… Une collision se règle par un SUFFIXE, jamais
 * en réécrivant une racine déjà portée.
 *
 * @throws {ProductCodeExhaustedError} toutes les racines essayées sont prises.
 */
export async function proposeProductCode(
  productId: string,
  availability: ProductCodeAvailability,
): Promise<string> {
  const base = referenceFrom(PRODUCT_CODE_PREFIX, productId);
  for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt += 1) {
    const candidate = attempt === 1 ? base : `${base}${String(attempt)}`;
    if (!(await availability.isTaken(candidate))) {
      return candidate;
    }
  }
  throw new ProductCodeExhaustedError(base, MAX_CODE_ATTEMPTS);
}

/** Un code de taille réduit à ce qu'un SKU porte : majuscules et chiffres. */
function skuSegment(code: string): string {
  return code
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/gu, "");
}
