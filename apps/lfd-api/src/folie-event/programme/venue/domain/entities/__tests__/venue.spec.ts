import {
  StaleVersionError,
  NameRequiredError,
} from "../../../../shared/domain/programme-errors.js";
import {
  ArchivedVenueError,
  IncompleteVenueAddressError,
  InvalidMaxAttendanceError,
} from "../../errors/venue-errors.js";
import { Venue, type VenueDetails } from "../venue.js";

const DETAILS: VenueDetails = {
  name: " La Terrasse ",
  address: {
    line1: "Piste des Arcs",
    line2: "",
    postalCode: "73700",
    city: "Bourg",
    countryCode: "fr",
  },
  maxAttendance: 800,
};
const declare = (over: Partial<VenueDetails> = {}) =>
  Venue.declare({ id: "v1", legalEntityId: "arcs" }, { ...DETAILS, ...over });

describe("Venue", () => {
  it("naît en service, nom rogné et pays en majuscules", () => {
    expect(declare().toPersistence()).toMatchObject({
      name: "La Terrasse",
      address: { countryCode: "FR" },
      status: "active",
      version: 1,
    });
  });

  it.each([0, -1, 1.5, Number.NaN])("refuse un maximum de %s", (maxAttendance) => {
    expect(() => declare({ maxAttendance })).toThrow(InvalidMaxAttendanceError);
  });

  it("refuse un nom vide et une adresse incomplète", () => {
    expect(() => declare({ name: "  " })).toThrow(NameRequiredError);
    const { address } = DETAILS;
    expect(() => declare({ address: { ...address, city: " " } })).toThrow(
      IncompleteVenueAddressError,
    );
    expect(() => declare({ address: { ...address, countryCode: "FRA" } })).toThrow(
      IncompleteVenueAddressError,
    );
  });

  it("dit ce qui a changé, et avance sa version", () => {
    const venue = declare();
    expect(venue.correct({ ...DETAILS, maxAttendance: 900 }, 1)).toEqual({
      maxAttendance: { from: 800, to: 900 },
    });
    expect(venue.toPersistence().version).toBe(2);
  });

  it("un envoi rejoué réussit sans rien changer ; un vrai désaccord est refusé", () => {
    const venue = declare();
    venue.correct({ ...DETAILS, maxAttendance: 900 }, 1);
    expect(venue.correct({ ...DETAILS, maxAttendance: 900 }, 1)).toBeNull();
    expect(() => venue.correct({ ...DETAILS, maxAttendance: 700 }, 1)).toThrow(StaleVersionError);
    expect(() => venue.archive(1)).toThrow(StaleVersionError);
  });

  it("archivé, il ne se modifie plus, mais se remet en service", () => {
    const venue = declare();
    expect(venue.archive(1)).toBe(true);
    expect(venue.archive(1)).toBe(false);
    expect(() => venue.correct({ ...DETAILS, name: "Autre" }, 2)).toThrow(ArchivedVenueError);
    expect(venue.restoreToService(2)).toBe(true);
    expect(venue.toPersistence()).toMatchObject({ status: "active", version: 3 });
  });
});
