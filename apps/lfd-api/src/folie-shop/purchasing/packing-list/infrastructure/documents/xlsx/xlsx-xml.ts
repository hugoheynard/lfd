import { damaged } from "./xlsx-limits.js";

const ATTRIBUTE = /([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/gu;
const ATTRIBUTES = String.raw`((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)`;
const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/**
 * Les balises ouvrantes de ce nom, par leurs attributs. Ce balayage sert à
 * BORNER ce qu'`exceljs` lira : une balise qu'il ne saurait pas lire refuse
 * donc le classeur, au lieu de passer à côté de la borne.
 *
 * @param max au-delà, `refusal` est levée sans lire la suite.
 */
export function openTags(
  xml: string,
  name: string,
  max: number,
  refusal: () => Error,
): readonly ReadonlyMap<string, string>[] {
  const count = countTags(xml, name, max);
  if (count > max) {
    throw refusal();
  }
  const tags = [...xml.matchAll(new RegExp(`<${name}${ATTRIBUTES}\\s*/?>`, "gu"))];
  if (tags.length !== count) {
    throw damaged();
  }
  return tags.map(
    ([, attributes = ""]) =>
      new Map(
        [...attributes.matchAll(ATTRIBUTE)].map(([, key = "", double, single]) => [
          key,
          decoded(double ?? single ?? ""),
        ]),
      ),
  );
}

/** Le nombre de balises ouvrantes de ce nom ; s'arrête juste après `max`. */
export function countTags(xml: string, name: string, max: number): number {
  const shape = new RegExp(`<${name}(?=[\\s/>])`, "gu");
  let count = 0;
  while (count <= max && shape.exec(xml) !== null) {
    count += 1;
  }
  return count;
}

export function escaped(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function decoded(value: string): string {
  return value.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/giu, (whole, dec, hex, name) => {
    if (name !== undefined) {
      return ENTITIES[String(name)] ?? whole;
    }
    const code = dec === undefined ? Number.parseInt(String(hex), 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}
