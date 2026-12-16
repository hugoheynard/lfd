import { UnreadablePackingListError } from "../../../domain/errors/packing-list-errors.js";
import { XLSX_LIMITS, damaged, tooBig } from "./xlsx-limits.js";
import { countTags, openTags } from "./xlsx-xml.js";

/** Une feuille visible et remplie : son nom, et son XML. */
export interface FilledSheet {
  readonly name: string;
  readonly xml: string;
}

/** Les feuilles qu'on propose, dans l'ordre des onglets ; une feuille masquée n'en est pas. */
export function filledSheets(parts: ReadonlyMap<string, string>): readonly FilledSheet[] {
  const { sheets } = XLSX_LIMITS;
  const tooMany = () => tooBig(`le classeur a plus de ${sheets} feuilles`);
  const tabs = openTags(parts.get("xl/workbook.xml") ?? "", "sheet", sheets, tooMany);
  const links = openTags(
    parts.get("xl/_rels/workbook.xml.rels") ?? "",
    "Relationship",
    XLSX_LIMITS.entries,
    tooMany,
  );
  const targets = new Map(links.map((link) => [link.get("Id"), link.get("Target") ?? ""]));
  if (tabs.length === 0) {
    throw damaged();
  }
  return tabs
    .filter((tab) => (tab.get("state") ?? "visible") === "visible")
    .map((tab) => ({
      name: tab.get("name") ?? "",
      xml: parts.get(partName(targets.get(tab.get("r:id")) ?? "")) ?? "",
    }))
    .filter(({ name, xml }) => name !== "" && holdsValues(xml));
}

/** @throws {UnreadablePackingListError} aucune feuille remplie, ou pas sous ce nom. */
export function chosenSheet(sheets: readonly FilledSheet[], name: string | null): FilledSheet {
  const [first] = sheets;
  if (first === undefined) {
    throw new UnreadablePackingListError(
      "aucune feuille visible du classeur n'est remplie. Affichez celle qui porte la liste, enregistrez, puis déposez-le de nouveau.",
    );
  }
  const chosen = name === null ? first : sheets.find((sheet) => sheet.name === name);
  if (chosen === undefined) {
    throw new UnreadablePackingListError(
      `le classeur n'a pas de feuille remplie « ${name} » (il a : ${sheets.map((sheet) => sheet.name).join(", ")}). Choisissez-en une autre.`,
    );
  }
  return chosen;
}

function partName(target: string): string {
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//u, "")}`;
  return path.toLowerCase();
}

function holdsValues(xml: string): boolean {
  return countTags(xml, "v", 0) > 0 || countTags(xml, "is", 0) > 0;
}
