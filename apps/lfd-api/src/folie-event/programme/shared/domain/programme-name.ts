import { NameRequiredError, NameTooLongError } from "./programme-errors.js";

const MAX_NAME_LENGTH = 120;

/** Le nom d'un lieu ou d'un thème, sans blanc autour : jamais vide. */
export function programmeName(value: string): string {
  const name = value.trim();
  if (name.length === 0) {
    throw new NameRequiredError();
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new NameTooLongError(MAX_NAME_LENGTH);
  }
  return name;
}
