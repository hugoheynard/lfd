import { eventAttendanceOf, venueAttendanceOf } from "../venue-attendance.js";

const space = (maxAttendance: number | null) => ({ maxAttendance });

describe("combien de personnes un lieu reçoit", () => {
  it("la somme des jauges de ses espaces", () => {
    expect(venueAttendanceOf(800, [space(120), space(80), space(300)])).toEqual({
      max: 500,
      spaceCount: 3,
      spacesWithoutLimit: 0,
    });
  });

  it("une jauge manque : le nombre saisi reste, et le manque se dit", () => {
    expect(venueAttendanceOf(800, [space(120), space(null)])).toEqual({
      max: 800,
      spaceCount: 2,
      spacesWithoutLimit: 1,
    });
  });

  it("sans espace, le nombre saisi", () => {
    expect(venueAttendanceOf(800, [])).toEqual({ max: 800, spaceCount: 0, spacesWithoutLimit: 0 });
  });
});

describe("la jauge exploitable d'un événement", () => {
  it("la somme des espaces où il se tient, pas celle du lieu", () => {
    expect(eventAttendanceOf(800, [space(120), space(80)])).toEqual({ max: 200, fromSpaces: true });
  });

  it("sans espace choisi, ou une jauge manquante n'importe où : celle du lieu", () => {
    const venue = { max: 800, fromSpaces: false };
    expect(eventAttendanceOf(800, [])).toEqual(venue);
    expect(eventAttendanceOf(800, [space(null), space(80)])).toEqual(venue);
    expect(eventAttendanceOf(800, [space(80), space(null)])).toEqual(venue);
  });
});
