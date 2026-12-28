/** `<accessId>.<secret>` : un ULID ne porte pas de point, un secret en base64url non plus. */
export const DOOR_TOKEN_SEPARATOR = ".";

/** L'accès et le secret qu'un jeton désigne ; `null` : mal formé. */
export function readDoorToken(
  token: string,
): { readonly accessId: string; readonly secret: string } | null {
  const cut = token.indexOf(DOOR_TOKEN_SEPARATOR);
  if (cut <= 0 || cut === token.length - 1) {
    return null;
  }
  return { accessId: token.slice(0, cut), secret: token.slice(cut + 1) };
}
