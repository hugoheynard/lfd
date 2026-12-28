import { EventMessage, MAX_BODY, MAX_SUBJECT, type MessageText } from "../event-message.js";
import { InvalidMessageError } from "../message-errors.js";

const FR = { subject: " Portes à 20 h ", body: " Bonjour.\n\nÀ samedi ! " };
const EN = { subject: "Doors at 8 pm", body: "Hello." };
// La date n'est comparée à aucune horloge.
const AT = new Date("2030-01-02T10:00:00.000Z");

const write = (fr: MessageText = FR, en: MessageText | null = null) =>
  EventMessage.write({
    id: "m1",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    fr,
    en,
    sentBy: "marie",
    sentAt: AT,
  });

describe("un message aux inscrits", () => {
  it("garde les retours à la ligne du corps, et naît en cours d'envoi", () => {
    expect(write().snapshot()).toMatchObject({
      fr: { subject: "Portes à 20 h", body: "Bonjour.\n\nÀ samedi !" },
      finishedAt: null,
    });
  });

  it("chacun lit sa langue ; le français, faute d'anglais", () => {
    expect(write(FR, EN).textFor("en")).toEqual({ language: "en", ...EN });
    expect(write().textFor("en").language).toBe("fr");
  });

  it.each([
    { subject: " ", body: "x" },
    { subject: "x", body: " " },
    { subject: "a".repeat(MAX_SUBJECT + 1), body: "x" },
    { subject: "x", body: "a".repeat(MAX_BODY + 1) },
    { subject: "x\r\nBcc: tous@exemple.fr", body: "x" },
  ])("refuse un objet ou un corps impossible (%#), en anglais aussi", (text) => {
    expect(() => write(text)).toThrow(InvalidMessageError);
    expect(() => write(FR, text)).toThrow(/en anglais/u);
  });

  it("la fin de l'envoi ne se redate pas", () => {
    const message = write();
    message.finish(AT);
    message.finish(new Date(AT.getTime() + 1));
    expect(message.snapshot().finishedAt).toEqual(AT);
  });
});
