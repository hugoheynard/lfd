// node --test dev-toolbox/__tests__/runtime-keys.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { FILES, listedKeys, verdict } from "../gates/runtime-keys.mjs";

const KEYS_SPEC = `
const NOT_DEPLOYED: Readonly<Record<string, string>> = {
  OUTBOX_PURGE: "purge à blanc",
};
const NOT_FORWARDED: Readonly<Record<string, string>> = {
  PORT: "fixé par le Dockerfile",
  MAILER_REPLY_TO: "lu en local seulement",
};
const SET_BY_WORKER: Readonly<Record<string, string>> = {
  SHOP_SHELF_CACHE_URL: "posée par le Worker",
};
`;

const AUDIT_SPEC = `const EXEMPTED = new Set([
    "MAILER_REPLY_TO", // cosmétique
  ]);`;

/** Un arbre accordé : chaque variante d'un test en change un seul maillon. */
function tree(overrides = {}) {
  return {
    worker: 'const RUNTIME_KEYS = [\n  "DATABASE_LFD_URL",\n  "OUTBOX_PURGE",\n] as const;',
    workflow: "run: |\n  for name in DATABASE_LFD_URL; do\n    echo $name\n  done",
    envReaders: 'optionalString("MAILER_REPLY_TO");\nrequired("DATABASE_LFD_URL");',
    appConfig: 'optionalString("OUTBOX_PURGE");\nread("PORT");\nread("SHOP_SHELF_CACHE_URL");',
    sentry: "",
    audit: 'setting: "OUTBOX_PURGE",',
    keysSpec: KEYS_SPEC,
    auditSpec: AUDIT_SPEC,
    ...overrides,
  };
}

test("admet : un arbre où les quatre listes s'accordent", () => {
  assert.deepEqual(verdict(tree()), []);
});

test("lit les listes d'exemption dans les specs", () => {
  assert.deepEqual(listedKeys(KEYS_SPEC, "NOT_FORWARDED"), ["PORT", "MAILER_REPLY_TO"]);
  assert.deepEqual(listedKeys(AUDIT_SPEC, "EXEMPTED"), ["MAILER_REPLY_TO"]);
  assert.equal(listedKeys(KEYS_SPEC, "ABSENT"), null);
});

test("refuse : un nom lu et non transmis", () => {
  const failures = verdict(tree({ sentry: '\nconst dsn = env("SENTRY_DSN");' }));
  assert.equal(failures.length, 1);
  assert.equal(failures[0].file, FILES.sentry);
  assert.equal(failures[0].line, 2);
  assert.match(failures[0].message, /SENTRY_DSN est lu .* ne le transmet pas/);
});

test("refuse : un nom transmis que personne ne lit", () => {
  const worker =
    'const RUNTIME_KEYS = [\n  "DATABASE_LFD_URL",\n  "OUTBOX_PURGE",\n  "SENTRY_DSN",\n] as const;';
  const failures = verdict(
    tree({ worker, workflow: "for name in DATABASE_LFD_URL SENTRY_DSN; do" }),
  );
  assert.equal(failures.length, 1);
  assert.equal(failures[0].line, 4);
  assert.match(failures[0].message, /SENTRY_DSN est transmis .* aucune configuration/);
});

test("refuse : un nom transmis que le déploiement ne pose pas", () => {
  const failures = verdict(
    tree({
      workflow: "for name in DATABASE_LFD_URL; do",
      keysSpec: KEYS_SPEC.replace("OUTBOX_PURGE:", "OTHER:"),
    }),
  );
  assert.equal(failures.length, 1);
  assert.match(
    failures[0].message,
    /OUTBOX_PURGE est transmis mais le déploiement ne le pose jamais/,
  );
});

test("refuse : un nom posé que le Worker ne transmet pas", () => {
  const failures = verdict(tree({ workflow: "\nfor name in DATABASE_LFD_URL STRAY_KEY; do" }));
  assert.equal(failures.length, 1);
  assert.equal(failures[0].file, FILES.workflow);
  assert.equal(failures[0].line, 2);
  assert.match(failures[0].message, /STRAY_KEY est posé par le déploiement/);
});

test("refuse : un nom de NOT_FORWARDED transmis quand même", () => {
  const worker =
    'const RUNTIME_KEYS = [\n  "DATABASE_LFD_URL",\n  "OUTBOX_PURGE",\n  "PORT",\n] as const;';
  const failures = verdict(tree({ worker, workflow: "for name in DATABASE_LFD_URL PORT; do" }));
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /PORT est dans NOT_FORWARDED/);
});

test("refuse : un réglage facultatif sans ligne d'audit ni exemption", () => {
  const worker =
    'const RUNTIME_KEYS = [\n  "DATABASE_LFD_URL",\n  "OUTBOX_PURGE",\n  "DATABASE_LFD_LISTEN_URL",\n] as const;';
  const failures = verdict(
    tree({
      worker,
      workflow: "for name in DATABASE_LFD_URL DATABASE_LFD_LISTEN_URL; do",
      appConfig:
        'optionalString("OUTBOX_PURGE");\nread("PORT");\nread("SHOP_SHELF_CACHE_URL");\noptionalString("DATABASE_LFD_LISTEN_URL");',
    }),
  );
  assert.equal(failures.length, 1);
  assert.equal(failures[0].file, FILES.appConfig);
  assert.equal(failures[0].line, 4);
  assert.match(
    failures[0].message,
    /DATABASE_LFD_LISTEN_URL .* l'audit de démarrage n'annonce pas/,
  );
});

test("auto-contrôle : une source devenue illisible échoue au lieu de passer", () => {
  for (const overrides of [
    { worker: "const KEYS = [];" },
    { workflow: "steps: []" },
    { keysSpec: "" },
    { auditSpec: "" },
  ]) {
    const failures = verdict(tree(overrides));
    assert.ok(failures.length > 0, JSON.stringify(overrides));
    assert.match(failures[0].message, /la porte ne lirait plus rien/);
  }
  const silent = verdict(tree({ envReaders: "", appConfig: "", sentry: "" }));
  assert.match(silent[0].message, /la porte ne lirait plus rien/);
});
