// node --test dev-toolbox/__tests__/light-images.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { unreducedBackgrounds, unreducedImages, unreducedMarkup } from "../gates/light-images.mjs";

const sources = (html) => unreducedImages(html).map(({ source }) => source);

test("voit une source calculée, même sur plusieurs lignes et après un « > »", () => {
  assert.deepEqual(
    unreducedImages('<p>\n<img\n  [class.big]="size > 2"\n  [src]="image.url"\n/>'),
    [{ line: 2, source: "image.url" }],
  );
  assert.deepEqual(
    sources('<img src="{{ image.url }}" />'),
    ["image.url"].map((u) => `{{ ${u} }}`),
  );
  assert.deepEqual(sources('<img [ngSrc]="url" />'), ["url"]);
});

test("accepte la réduction dans la balise, et une image fixe de l'application", () => {
  assert.deepEqual(sources('<img [src]="image.url | mediaWidth: 360" />'), []);
  assert.deepEqual(sources('<img src="brand/lfc-mark.png" />'), []);
});

test("ne juge pas un commentaire", () => {
  assert.deepEqual(sources('<!-- <img [src]="url" /> -->'), []);
});

test("un fond calculé passe par sizedMedia", () => {
  assert.equal(unreducedBackgrounds("`url(${JSON.stringify(sizedMedia(url, 900))})`").length, 0);
  assert.equal(unreducedBackgrounds("a;\n`url(${image.url})`")[0]?.line, 2);
});

test("le HTML posé dans un écran passe par withLightImages", () => {
  assert.equal(unreducedMarkup("host.innerHTML = withLightImages(html);").length, 0);
  assert.equal(unreducedMarkup("s.bypassSecurityTrustHtml(withLightImages(p.html))").length, 0);
  assert.equal(unreducedMarkup("host.innerHTML = '';\nif (a.innerHTML === b) {}").length, 0);
  assert.equal(unreducedMarkup("a;\nhost.innerHTML = html;")[0]?.line, 2);
  assert.equal(unreducedMarkup("s.bypassSecurityTrustHtml(p.html)").length, 1);
});
