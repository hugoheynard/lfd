#!/usr/bin/env node
/**
 * Porte : **une image du fonds se demande à la largeur où on l'affiche**, jamais
 * dans son format d'origine.
 *
 * Demandée par Hugo le 2026-12-31. Une photo du fonds pèse jusqu'à 7 Mo, sa
 * vignette 41 Ko, et rien ne le montre à l'écran : la page est seulement lente.
 *
 * Toute balise `<img>` d'un gabarit dont la source se calcule est jugée :
 *
 * 1. `[src]="url | mediaWidth: 360"` : la réduction se lit dans la balise ;
 * 2. sinon, elle est inscrite dans `REDUCED_IN_CODE`, avec le fichier qui la
 *    réduit — la porte vérifie qu'il appelle `sizedMedia` ;
 * 3. ou dans `NOT_FROM_LIBRARY`, avec sa raison : une photo protégée, lue en
 *    `blob:`, ou une image de l'application.
 *
 * Un fond posé par `url(${…})` doit appeler `sizedMedia` sur place.
 *
 * Du HTML d'e-mail posé tel quel dans un écran (`innerHTML =`,
 * `bypassSecurityTrustHtml(`) passe par `withLightImages`.
 *
 * ⚠️ Ce qu'elle ne voit pas : qu'une image inscrite dans `NOT_FROM_LIBRARY`
 * devienne un jour une image du fonds. Le HTML qui PART par e-mail n'est pas lu
 * ici : `MailImageCopier.copy` exige une largeur, et range la copie réduite.
 *
 * Usage : `pnpm gate light-images`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SKIP_DIRS = new Set(["node_modules", "dist", "coverage", "__tests__", ".angular"]);
/** Le HTML des e-mails n'est pas un gabarit d'écran ; l'API n'en a pas. */
const NOT_SCREENS = ["packages/mailer/", "apps/lfd-api/"];

const SHOP = "apps/lfc-ecommerce-frontend/src/";
const OFFICE = "apps/lfd-backoffice-frontend/src/app/";
const UI = "packages/b2b-ui/src/";

/** `gabarit › source` : le fichier qui réduit cette image avant de la donner à la balise. */
export const REDUCED_IN_CODE = {
  [`${SHOP}app/client/cart/cart-gift-line/cart-gift-line.html › image.src`]: `${SHOP}app/client/cart/cart-gift-line/cart-gift-line.ts`,
  [`${SHOP}app/client/event-banner/event-banner.html › image.src`]: `${SHOP}app/client/shop/operation-event.ts`,
  [`${SHOP}app/client/operation-page/galette-booking/galette-booking.html › photo().src`]: `${SHOP}app/client/operation-page/galette-booking/galette-booking.ts`,
  [`${SHOP}app/client/operation-page/galette-extras/galette-extras.html › card.src`]: `${SHOP}app/client/operation-page/galette-extras/galette-extras.ts`,
  [`${SHOP}app/client/operation-page/operation-page.html › art.src`]: `${SHOP}app/client/operation-page/operation-page.ts`,
  [`${SHOP}app/client/pro-landing/pro-featured-card/pro-featured-card.html › card().src`]: `${SHOP}app/client/pro-landing/pro-landing.ts`,
  [`${SHOP}app/client/shop/operation-notice/operation-notice.html › image.src`]: `${SHOP}app/client/shop/operation-notice/operation-notice.ts`,
  [`${SHOP}app/client/shop/product-sheet/product-sheet.html › artSrc()`]: `${SHOP}app/client/shop/product-sheet/product-sheet.ts`,
  [`${SHOP}app/client/shop/product-tile/product-tile.html › artSrc()`]: `${SHOP}app/client/shop/product-tile/product-tile.ts`,
  [`${SHOP}app/client/shop/storefront/info-card/info-card.html › src`]: `${SHOP}app/client/shop/storefront/info-card/info-card.ts`,
  [`${SHOP}app/client/suggestions/usual-group-card/usual-group-card.html › tile.src`]: `${SHOP}app/client/suggestions/usual-group-card/usual-group-card.ts`,
  [`${OFFICE}mediatheque/ui/library-choice/library-choice.html › thumb(image.url)`]: `${OFFICE}mediatheque/ui/library-choice/library-choice.ts`,
  [`${OFFICE}mediatheque/ui/mediatheque-page/mediatheque-page.html › tileSource(item.url)`]: `${OFFICE}mediatheque/ui/mediatheque-page/mediatheque-page.ts`,
  [`${OFFICE}mediatheque/ui/palette-strip/palette-strip.html › thumb(sample)`]: `${OFFICE}mediatheque/ui/palette-strip/palette-strip.ts`,
  [`${OFFICE}pim/catalogue/library-picker/library-picker.html › thumb(image.url)`]: `${OFFICE}pim/catalogue/library-picker/library-picker.ts`,
  [`${OFFICE}pim/catalogue/media-gallery/media-gallery.html › thumb(slot.url)`]: `${OFFICE}pim/catalogue/media-gallery/media-gallery.ts`,
  [`${OFFICE}pim/catalogue/product-form/form-sections/variant-visuals/variant-visuals-form.html › slot.url`]: `${OFFICE}pim/catalogue/product-form/form-sections/variant-visuals/variant-visuals-form.ts`,
  [`${OFFICE}pim/catalogue/product-form/form-sections/visuals/alt-text-panel/alt-text-panel.html › preview()`]: `${OFFICE}pim/catalogue/product-form/form-sections/visuals/alt-text-panel/alt-text-panel.ts`,
};

const PROTECTED = "photo protégée, lue en blob";
const LOCAL = "photo que la personne vient de choisir, encore dans son navigateur";
const APP_ART = "dessin de l'application";
const NO_CALLER = "aucun écran ne lui donne d'image (vérifié le 2026-12-31)";

/** `gabarit › source` : pourquoi cette image ne vient pas du fonds. */
export const NOT_FROM_LIBRARY = {
  [`${SHOP}app/client/mes-commandes/report-dialog/report-dialog.html › photo.preview`]: LOCAL,
  [`${SHOP}app/client/operation-page/operation-page.html › src`]: APP_ART,
  [`${SHOP}shared/fold-banner-carousel/fold-banner-carousel.html › banner.image`]: NO_CALLER,
  [`${SHOP}shared/fold-product-card/fold-product-card.html › p.image`]: NO_CALLER,
  [`${SHOP}shared/product-card/product-card.html › p.image`]: NO_CALLER,
  [`${OFFICE}b2b/demandes/order-problem-details/order-problem-details.html › photo.url`]: PROTECTED,
  [`${OFFICE}commandes/handover-proof-card/handover-proof-card.html › photo`]: PROTECTED,
  [`${OFFICE}commandes/handover-proof-card/handover-proof-card.html › signature`]: PROTECTED,
  [`${OFFICE}comptabilite/entites-juridiques/detail/legal-entity-logo-card/legal-entity-logo-card.html › src`]:
    PROTECTED,
  [`${OFFICE}comptabilite/entites-juridiques/detail/mandate-settings-card/mandate-settings-card.html › src`]:
    PROTECTED,
  [`${OFFICE}fiche-client/correct-proof-panel/correct-proof-panel.html › source`]: PROTECTED,
  [`${OFFICE}fiche-client/proof-panel/proof-panel.html › piece`]: PROTECTED,
  [`${OFFICE}livraison/address-procedure-preview/address-procedure-preview.html › url`]: PROTECTED,
  [`${OFFICE}livraison/incident-photo/incident-photo.html › url()`]: PROTECTED,
  [`${OFFICE}livraison/my-round-step-photo/my-round-step-photo.html › url()`]: PROTECTED,
  [`${OFFICE}supervision/quality-panel/quality-panel.html › photo.preview`]: LOCAL,
  [`${OFFICE}supervision/quality-photo/quality-photo.html › url()`]: PROTECTED,
  [`${UI}cart/cart-row/cart-row.html › src`]: NO_CALLER,
  [`${UI}catalog/product-row/product-row.html › p.image`]: NO_CALLER,
  [`${UI}company/kbis-capture-panel/kbis-capture-panel.html › url`]: LOCAL,
  [`${UI}photo-cards/photo-card-form/photo-card-form.html › url`]: PROTECTED,
  [`${UI}photo-cards/photo-card-viewer/photo-card-viewer.html › src`]: PROTECTED,
  [`${UI}photo-cards/photo-cards-editor/photo-cards-editor.html › url`]: PROTECTED,
};

const blank = (text) => text.replace(/[^\n]/gu, " ");

/** Les commentaires effacés, sauts de ligne gardés. */
function withoutComments(source) {
  return source
    .replace(/<!--[\s\S]*?-->/gu, blank)
    .replace(/\/\*[\s\S]*?\*\//gu, blank)
    .replace(/(^|\s)\/\/.*$/gmu, blank);
}

/** Les images d'un gabarit dont la source se calcule sans `mediaWidth` : `[{ line, source }]`. */
export function unreducedImages(template) {
  const html = withoutComments(template);
  return [...html.matchAll(/<img\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gu)].flatMap((tag) => {
    const bound =
      /\s\[(?:attr\.)?(?:src|ngSrc)\]\s*=\s*"([^"]*)"/u.exec(tag[0]) ??
      /\s(?:src|ngSrc)\s*=\s*"([^"]*\{\{[^"]*)"/u.exec(tag[0]);
    if (bound === null || /\|\s*mediaWidth\s*:/u.test(bound[1])) return [];
    return [{ line: lineAt(html, tag.index), source: bound[1].trim().replace(/\s+/gu, " ") }];
  });
}

/** Les fonds d'image calculés sans réduction : `[{ line }]`. */
export function unreducedBackgrounds(source) {
  const code = withoutComments(source);
  return [...code.matchAll(/url\(["']?\$\{(?![^`]*\bsizedMedia\()/gu)].map((match) => ({
    line: lineAt(code, match.index),
  }));
}

/** Du HTML posé dans la page sans que ses images soient réduites : `[{ line }]`. */
export function unreducedMarkup(source) {
  const code = withoutComments(source);
  return [
    ...code.matchAll(
      /(?:\.innerHTML\s*=(?!=)|\bbypassSecurityTrustHtml\()(?!\s*(?:withLightImages\(|(?:''|"")\s*;))/gu,
    ),
  ].map((match) => ({ line: lineAt(code, match.index) }));
}

function filesUnder(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : filesUnder(path);
    return /\.(?:html|ts)$/u.test(entry.name) && !/\.(?:spec|test|d)\.ts$/u.test(entry.name)
      ? [path]
      : [];
  });
}

function screenFiles() {
  return ["apps", "packages"]
    .flatMap((parent) =>
      readdirSync(join(ROOT, parent), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => filesUnder(join(ROOT, parent, entry.name, "src"))),
    )
    .map((path) => relative(ROOT, path))
    .filter((file) => !NOT_SCREENS.some((prefix) => file.startsWith(prefix)));
}

function reduces(file) {
  const path = join(ROOT, file);
  return existsSync(path) && /\bsizedMedia\(/u.test(withoutComments(readFileSync(path, "utf8")));
}

function main() {
  const unused = new Set([...Object.keys(REDUCED_IN_CODE), ...Object.keys(NOT_FROM_LIBRARY)]);
  const faults = [];
  const files = screenFiles();
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const { line, source: from } of unreducedImages(source)) {
      const key = `${file} › ${from}`;
      unused.delete(key);
      if (key in NOT_FROM_LIBRARY) continue;
      const reducer = REDUCED_IN_CODE[key];
      if (reducer === undefined) {
        faults.push({ file, line, message: `« ${from} » se charge dans son format d'origine` });
      } else if (!reduces(reducer)) {
        faults.push({ file, line, message: `${reducer} n'appelle plus sizedMedia` });
      }
    }
    if (!file.endsWith(".ts")) continue;
    for (const { line } of unreducedBackgrounds(source)) {
      faults.push({ file, line, message: "fond d'image calculé sans sizedMedia" });
    }
    for (const { line } of unreducedMarkup(source)) {
      faults.push({ file, line, message: "HTML posé dans la page sans withLightImages" });
    }
  }
  if (faults.length + unused.size > 0) {
    console.error(`\n${FAIL} light-images\n`);
    for (const fault of faults) flag(fault);
    for (const key of unused) {
      // sans ligne : l'inscription ne correspond plus à aucune balise du gabarit
      flag({ file: key.split(" › ")[0], message: `inscription devenue inutile : ${key}` });
    }
    console.error(
      '\n  Réduire dans la balise : [src]="url | mediaWidth: 360" (`@lfd/front-ops/media-width`),\n' +
        "  à deux fois la largeur affichée. Réduite dans la classe ? L'inscrire dans\n" +
        "  REDUCED_IN_CODE. Pas une image du fonds ? Dans NOT_FROM_LIBRARY, avec sa raison.\n",
    );
    process.exit(1);
  }
  console.log(
    `${OK} light-images : ${files.length} fichiers lus, aucune image du fonds dans son format d'origine.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
