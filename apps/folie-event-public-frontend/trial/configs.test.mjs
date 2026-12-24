/**
 * Une liaison vers `lfd-api` sans `entrypoint` donnerait au site l'API entière,
 * hors de la passerelle et de sa limite de débit
 * (`documentation/folie-event/plan-front.md`, § 9 bis).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import ts from 'typescript';

const read = (path) => {
  const url = new URL(path, import.meta.url);
  return ts.parseConfigFileTextToJson(url.pathname, readFileSync(url, 'utf8')).config;
};

test("le site n'atteint lfd-api que par son point d'entrée de lecture", () => {
  const { services } = read('../wrangler.jsonc');
  assert.deepEqual(services, [
    { binding: 'EVENTS', service: 'lfd-api', entrypoint: 'PublishedEventPages' },
  ]);
});

test("l'essai ne nomme aucun Worker de production", () => {
  for (const file of ['api', 'gateway', 'site']) {
    const config = read(`./${file}.wrangler.jsonc`);
    const named = [config.name, ...(config.services ?? []).map(({ service }) => service)];
    assert.ok(
      named.every((name) => name.startsWith('folie-event-')),
      String(named),
    );
  }
});
