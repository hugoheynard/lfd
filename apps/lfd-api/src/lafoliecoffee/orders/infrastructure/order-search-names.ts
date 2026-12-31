import { matchWord, searchTermsOf, searchWordsOf, typoBudget } from "@lfd/contracts/text-search";

import { Prisma } from "../../../platform/database/client/client.js";
import { foldedText } from "../../../platform/database/folded-text.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";

/** Les clients qu'un mot désigne : des sociétés, et des personnes qui commandent. */
export interface NamedCustomers {
  readonly companyIds: readonly string[];
  readonly userIds: readonly string[];
}

interface NameRow {
  readonly kind: "company" | "user";
  readonly id: string;
  readonly name: string;
}

/** Les noms où la liste cherche : raison sociale et enseigne, prénom et nom de qui a commandé. */
const NAMES = Prisma.sql`
  SELECT 'company' AS "kind", c."id", CONCAT_WS(' ', c."raison_sociale", c."enseigne") AS "name"
    FROM "public"."companies" c
  UNION ALL
  SELECT 'user', u."id", CONCAT_WS(' ', u."first_name", u."last_name")
    FROM "public"."users" u
   WHERE EXISTS (SELECT 1 FROM "public"."orders" o WHERE o."placed_by_user_id" = u."id")`;

function customersOf(rows: readonly NameRow[]): NamedCustomers {
  const idsOf = (kind: NameRow["kind"]): string[] =>
    rows.filter((row) => row.kind === kind).map(({ id }) => id);
  return { companyIds: idsOf("company"), userIds: idsOf("user") };
}

/**
 * Pour chaque mot, les clients que **seuls les accents** séparent de lui : « lea »
 * pour « Léa ». Ceux que `contains` trouve déjà n'y sont pas, la liste reste donc
 * courte même pour une seule lettre. Une lecture pour tous les mots.
 */
export async function customersBarringAccents(
  prisma: PrismaService,
  terms: readonly string[],
): Promise<readonly NamedCustomers[]> {
  const typed = terms.map((term) => ({
    lowered: term.toLowerCase(),
    folded: searchTermsOf(term).join(" "),
  }));
  const rows = await prisma.$queryRaw<readonly (NameRow & { readonly rank: number })[]>`
    SELECT t."rank"::int AS "rank", n."kind", n."id", n."name"
      FROM (${NAMES}) n
      JOIN UNNEST(${typed.map(({ lowered }) => lowered)}::text[],
                  ${typed.map(({ folded }) => folded)}::text[])
           WITH ORDINALITY AS t("lowered", "folded", "rank")
        ON POSITION(t."folded" IN ${foldedText(Prisma.sql`n."name"`)}) > 0
       AND POSITION(t."lowered" IN LOWER(n."name")) = 0`;
  return terms.map((_, index) => customersOf(rows.filter(({ rank }) => rank === index + 1)));
}

/** Un mot assez long pour porter une faute, et sans chiffre : un numéro ne s'approche jamais. */
function mayBeMistyped(term: string): boolean {
  return !/\p{N}/u.test(term) && searchWordsOf(term).some((word) => typoBudget(word.length) > 0);
}

/** Le nom répond-il au mot à une ou deux fautes près, et pas exactement ? */
function nearlyNames(term: string, name: string): boolean {
  const words = searchWordsOf(name);
  const matches = searchWordsOf(term).map((typed) => matchWord(typed, words));
  return !matches.includes("none") && matches.includes("approximate");
}

/**
 * Pour chaque mot, les clients dont le nom y répond **à une ou deux fautes près**,
 * par le moteur commun ; `null` quand aucun mot n'en a : relire la liste ne
 * rendrait rien de plus.
 *
 * Lit tous les noms : à n'appeler que lorsque la recherche exacte n'a rien rendu.
 */
export async function customersNearlyNamed(
  prisma: PrismaService,
  terms: readonly string[],
): Promise<readonly NamedCustomers[] | null> {
  if (!terms.some(mayBeMistyped)) {
    return null;
  }
  const names = await prisma.$queryRaw<readonly NameRow[]>`${NAMES}`;
  const found = terms.map((term) =>
    mayBeMistyped(term) ? names.filter(({ name }) => nearlyNames(term, name)) : [],
  );
  return found.every((rows) => rows.length === 0) ? null : found.map(customersOf);
}
