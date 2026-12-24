import {
  buildLocalized,
  type Languages,
  type Localized,
} from "../../../platform/i18n/localized-text.js";
import { InvalidLegalContentError } from "./legal-text-errors.js";

/** Les langues d'un texte légal. Le français fait foi. */
export const LEGAL_TEXT_LANGUAGES: Languages<"fr", "fr" | "en"> = {
  source: "fr",
  all: ["fr", "en"],
};

type Locale = (typeof LEGAL_TEXT_LANGUAGES.all)[number];
export type LegalProse = Localized<"fr", Locale>;
export type LegalProseInput = Partial<Record<Locale, string | undefined>>;

export interface LegalArticle {
  readonly heading: LegalProse;
  readonly body: LegalProse;
}

/** Un texte entier : son titre, ses articles dans l'ordre. */
export interface LegalContent {
  readonly title: LegalProse;
  readonly articles: readonly LegalArticle[];
}

export interface LegalContentInput {
  readonly title: LegalProseInput;
  readonly articles: readonly {
    readonly heading: LegalProseInput;
    readonly body: LegalProseInput;
  }[];
}

const MAX_ARTICLES = 100;
const MAX_TITLE = 200;
const MAX_BODY = 20_000;

/** @throws {InvalidLegalContentError} trop long, ou trop d'articles. */
export function checkedContent({ title, articles }: LegalContentInput): LegalContent {
  if (articles.length > MAX_ARTICLES) {
    throw new InvalidLegalContentError(`Un texte a ${String(MAX_ARTICLES)} articles au plus.`);
  }
  return {
    title: prose("Le titre", title, MAX_TITLE),
    articles: articles.map(({ heading, body }, i) => ({
      heading: prose(`Le titre de l'article ${String(i + 1)}`, heading, MAX_TITLE),
      body: prose(`Le texte de l'article ${String(i + 1)}`, body, MAX_BODY),
    })),
  };
}

/** Le même texte, écrit toujours pareil : ce qu'on compare, et ce dont on prend l'empreinte. */
export function canonical({ title, articles }: LegalContent): string {
  const said = (text: LegalProse) => LEGAL_TEXT_LANGUAGES.all.map((locale) => text[locale] ?? null);
  return JSON.stringify([
    said(title),
    articles.map(({ heading, body }) => [said(heading), said(body)]),
  ]);
}

function prose(field: string, values: LegalProseInput, max: number): LegalProse {
  const text = buildLocalized(LEGAL_TEXT_LANGUAGES, field, values);
  if (LEGAL_TEXT_LANGUAGES.all.some((locale) => (text[locale] ?? "").length > max)) {
    throw new InvalidLegalContentError(
      `${field} est trop long : ${String(max)} caractères au plus.`,
    );
  }
  return text;
}
