/** Un jeton d'en-tête ; absent ou vide, `null`, et la même réponse qu'un jeton faux. */
export function headerToken(header: string | undefined): string | null {
  const token = header?.trim() ?? "";
  return token === "" ? null : token;
}
