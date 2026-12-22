import { phoneMatchKey } from "../services/phone-match-key.js";

const DIACRITIC = /\p{Diacritic}/gu;
const NUMBER_SHAPED = /^[0-9+().\-\s]+$/u;
/** Deux ou trois chiffres se trouvent dans n'importe quel SIRET. */
const NUMBER_MIN_DIGITS = 4;

/**
 * Ce que l'équipe tape pour retrouver un client : ses mots, sans casse ni
 * accent, dont CHACUN doit se trouver (« martin léa » trouve Léa Martin) ; et,
 * si la saisie a la forme d'un numéro, ses chiffres — un SIRET dicté par
 * groupes — et sa clé de téléphone.
 */
export class ClientSearchTerm {
  private constructor(
    readonly words: readonly string[],
    readonly digits: string | null,
    readonly phoneKey: string | null,
  ) {}

  static of(raw: string): ClientSearchTerm {
    const text = raw.normalize("NFD").replace(DIACRITIC, "").toLowerCase().trim();
    const digits = NUMBER_SHAPED.test(text) ? text.replace(/[^0-9]/gu, "") : "";
    const isNumber = digits.length >= NUMBER_MIN_DIGITS;
    return new ClientSearchTerm(
      text.split(/\s+/u).filter((word) => word !== ""),
      isNumber ? digits : null,
      isNumber ? phoneMatchKey(text) : null,
    );
  }
}
