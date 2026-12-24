import { CorruptedRecordError, isJsonRecord } from "../../../platform/database/json-columns.js";
import { localizedColumn, readLocalizedColumn } from "../../../platform/i18n/localized-text.js";
import { LEGAL_TEXT_KINDS, type LegalTextKind } from "../../channels/legal-text-ref.js";
import { LEGAL_TEXT_LANGUAGES, type LegalContent } from "../domain/legal-content.js";

const CONTENT = "legal_texts.content";

export function contentColumn({ title, articles }: LegalContent) {
  return {
    title: localizedColumn(LEGAL_TEXT_LANGUAGES, title),
    articles: articles.map(({ heading, body }) => ({
      heading: localizedColumn(LEGAL_TEXT_LANGUAGES, heading),
      body: localizedColumn(LEGAL_TEXT_LANGUAGES, body),
    })),
  };
}

export function readContent(value: unknown): LegalContent {
  if (!isJsonRecord(value) || !Array.isArray(value["articles"])) {
    throw new CorruptedRecordError(CONTENT);
  }
  return {
    title: readLocalizedColumn(LEGAL_TEXT_LANGUAGES, value["title"], CONTENT),
    articles: value["articles"].map((article: unknown) => {
      if (!isJsonRecord(article)) {
        throw new CorruptedRecordError(CONTENT);
      }
      return {
        heading: readLocalizedColumn(LEGAL_TEXT_LANGUAGES, article["heading"], CONTENT),
        body: readLocalizedColumn(LEGAL_TEXT_LANGUAGES, article["body"], CONTENT),
      };
    }),
  };
}

export function readKind(value: string): LegalTextKind {
  const kind = LEGAL_TEXT_KINDS.find((known) => known === value);
  if (kind === undefined) {
    throw new CorruptedRecordError("legal_texts.legal_text.kind");
  }
  return kind;
}
