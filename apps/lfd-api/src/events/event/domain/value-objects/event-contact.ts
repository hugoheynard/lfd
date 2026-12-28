import { InvalidEventContactError } from "../errors/event-contact-errors.js";

/** Une forme plausible, pas la grammaire RFC : le client se rappelle par téléphone sinon. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u;

/** Ce qui se note d'un client sans compte. */
export interface EventContactFields {
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
}

/**
 * **Le client sans compte** d'un événement : un particulier facturé hors de
 * l'application. Une donnée personnelle : aucun refus ne répète ce qui a été
 * saisi, les messages d'erreur se journalisent.
 */
export class EventContact implements EventContactFields {
  private constructor(
    readonly name: string,
    readonly phone: string | null,
    readonly email: string | null,
  ) {}

  /** @throws {InvalidEventContactError} nom vide, ou e-mail mal formé. */
  static of(fields: EventContactFields): EventContact {
    const name = fields.name.trim();
    if (name === "") {
      throw new InvalidEventContactError("le nom manque — écrivez au moins un nom");
    }
    const email = blankToNull(fields.email);
    if (email !== null && !EMAIL_PATTERN.test(email)) {
      throw new InvalidEventContactError(
        "l'adresse e-mail n'est pas valable — corrigez-la, ou laissez-la vide",
      );
    }
    return new EventContact(name, blankToNull(fields.phone), email);
  }
}

function blankToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}
