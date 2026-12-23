/** Sans 0, O, 1, I ni L : un code se lit à voix haute sans hésiter. */
export const SHORT_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const SHORT_CODE_LENGTH = 8;

const FORMAT = new RegExp(`^[${SHORT_CODE_ALPHABET}]{${String(SHORT_CODE_LENGTH)}}$`, "u");

/** La forme d'un code court, tel qu'il est gardé : ni espace, ni minuscule. */
export function isShortCode(value: string): boolean {
  return FORMAT.test(value);
}
