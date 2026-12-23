// node --test dev-toolbox/__tests__/sentry-privacy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { ADMITTED, DOORS, verdict } from "../gates/sentry-privacy.mjs";

const IMPORT = 'import * as Sentry from "@sentry/nestjs";\n';
const [API_DOOR, FRONT_DOOR] = DOORS;
const SETTINGS = ADMITTED.find((path) => path.endsWith("sentry-options.ts"));
const sound = {
  [API_DOOR]: `${IMPORT}Sentry.init({ ...options });`,
  [SETTINGS]: "export const NOTHING_PERSONAL = {};",
  [FRONT_DOOR]:
    'const Sentry = await import("@sentry/angular");\nSentry.init({ dsn, ...NOTHING_PERSONAL });',
};
const judge = (over = {}) =>
  verdict(Object.entries({ ...sound, ...over }).map(([path, source]) => ({ path, source })));

test("les deux portes, avec leurs réglages, passent", () => {
  assert.deepEqual(judge(), []);
});

test("une porte sans NOTHING_PERSONAL échoue, même s'il est cité en commentaire", () => {
  const [front] = judge({ [FRONT_DOOR]: `${IMPORT}// NOTHING_PERSONAL\nSentry.init({ dsn });` });
  assert.equal(front.file, FRONT_DOOR);
  const [api] = judge({ [SETTINGS]: "export const OPTIONS = {};" });
  assert.equal(api.file, SETTINGS);
});

test("un second Sentry échoue, par import statique ou à la demande", () => {
  const failures = judge({ "gateway/src/x.ts": `${IMPORT}Sentry.init({ dsn });` });
  assert.equal(failures.length, 2);
  assert.match(failures[1].message, /second Sentry/);
  assert.equal(judge({ "apps/a/src/y.ts": 'await import("@sentry/browser");' }).length, 1);
});

test("une donnée ajoutée à la main échoue, avec sa ligne", () => {
  const filter = ADMITTED.find((path) => path.endsWith("app-error.filter.ts"));
  for (const call of [
    "Sentry.setUser({ id })",
    "Sentry.setContext('client', client)",
    "captureMessage(email)",
    "captureException(error, { extra: body })",
    "captureException(wrap(error), hint)",
  ]) {
    const failures = judge({ [filter]: `${IMPORT}${call};` });
    assert.equal(failures.length, 1, call);
    assert.equal(failures[0].line, 2);
  }
  assert.deepEqual(judge({ [filter]: `${IMPORT}captureException(wrap(error, 1));` }), []);
});

test("les tests et les autres `setContext` ne comptent pas", () => {
  assert.deepEqual(
    judge({ "apps/a/src/__tests__/x.spec.ts": `${IMPORT}Sentry.init({ dsn });` }),
    [],
  );
  assert.deepEqual(judge({ "apps/a/src/z.ts": "logger.setContext('x');" }), []);
});
