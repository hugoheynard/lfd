import { OneEveningApplication } from "../../../shared/application/__tests__/seating-doubles.js";
import { DuplicateSeatingApplicationError } from "../../../shared/domain/seating-errors.js";
import { RegisteredSeatingApplications } from "../seating-applications.js";

describe("les applications branchées", () => {
  it("rend celle d'un type, rien pour un autre — un lieu n'est pas un sujet", () => {
    const application = new OneEveningApplication();
    const applications = new RegisteredSeatingApplications([application]);
    expect(applications.forSubject("session")).toBe(application);
    expect(applications.forPlace("venue")).toBe(application);
    expect(applications.forSubject("venue")).toBeNull();
    expect(applications.forPlace("session")).toBeNull();
  });

  it("refuse deux applications pour un même type", () => {
    const twice = [new OneEveningApplication(), new OneEveningApplication()];
    expect(() => new RegisteredSeatingApplications(twice)).toThrow(
      DuplicateSeatingApplicationError,
    );
  });
});
