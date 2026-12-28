import { InvalidEventContactError } from "../../errors/event-contact-errors.js";
import { EventContact } from "../event-contact.js";

describe("EventContact", () => {
  it("rogne, et un blanc vaut une absence", () => {
    expect(EventContact.of({ name: " Mme Roy ", phone: "  ", email: "" })).toEqual({
      name: "Mme Roy",
      phone: null,
      email: null,
    });
    expect(
      EventContact.of({ name: "Mme Roy", phone: " 06 01 ", email: " roy@exemple.fr " }),
    ).toMatchObject({ phone: "06 01", email: "roy@exemple.fr" });
  });

  it("refuse un nom vide", () => {
    expect(() => EventContact.of({ name: " ", phone: null, email: null })).toThrow(
      InvalidEventContactError,
    );
  });

  it.each(["roy", "roy@", "roy@exemple", "a b@exemple.fr"])(
    "refuse l'e-mail « %s » sans le répéter dans le message",
    (email) => {
      const attempt = () => EventContact.of({ name: "Mme Roy", phone: null, email });
      expect(attempt).toThrow(InvalidEventContactError);
      expect(attempt).not.toThrow(email);
    },
  );
});
