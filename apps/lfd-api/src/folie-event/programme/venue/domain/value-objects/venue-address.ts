import { IncompleteVenueAddressError } from "../errors/venue-errors.js";

export interface VenueAddressParts {
  readonly line1: string;
  /** Vide s'il n'y en a pas. */
  readonly line2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
}

const COUNTRY_CODE = /^[A-Z]{2}$/u;

/** Où se tient l'événement : ce que le billet et la page publique montreront. */
export class VenueAddress {
  private constructor(readonly parts: VenueAddressParts) {}

  /** @throws {IncompleteVenueAddressError} */
  static of(input: VenueAddressParts): VenueAddress {
    const parts = {
      line1: input.line1.trim(),
      line2: input.line2.trim(),
      postalCode: input.postalCode.trim(),
      city: input.city.trim(),
      countryCode: input.countryCode.trim().toUpperCase(),
    };
    const complete = parts.line1 !== "" && parts.postalCode !== "" && parts.city !== "";
    if (!complete || !COUNTRY_CODE.test(parts.countryCode)) {
      throw new IncompleteVenueAddressError();
    }
    return new VenueAddress(parts);
  }

  /** Sur une ligne, pour le journal. */
  toString(): string {
    const { line1, line2, postalCode, city, countryCode } = this.parts;
    return [line1, line2, `${postalCode} ${city}`, countryCode].filter((p) => p !== "").join(", ");
  }

  equals(other: VenueAddress): boolean {
    const [a, b] = [this.parts, other.parts];
    return (
      a.line1 === b.line1 &&
      a.line2 === b.line2 &&
      a.postalCode === b.postalCode &&
      a.city === b.city &&
      a.countryCode === b.countryCode
    );
  }
}
