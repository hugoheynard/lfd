import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { git, openHotfixes } from "../hotfix/hotfix-debt.mjs";
import { chooseTargets, refusals } from "../hotfix/hotfix.mjs";

const SCRIPT = fileURLToPath(new URL("../hotfix/hotfix.mjs", import.meta.url));
const roots = [];
let repo;

function commit(message, file, content = message) {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), content);
  git(["add", "."], repo);
  git(["commit", "--no-verify", "-m", message], repo);
  return git(["rev-parse", "HEAD"], repo);
}

/** Un hotfix parti : un commit hors de dev, son tag sur origin. */
function shipHotfix(slug, from = "main") {
  git(["switch", "-c", `hotfix/${slug}`, from], repo);
  const sha = commit(`fix: ${slug}`, "gateway/a.ts");
  git(["push", "origin", `${sha}:refs/tags/hotfix-prod/${slug}`], repo);
  git(["switch", "dev"], repo);
  return sha;
}

const run = (...args) => spawnSync("node", [SCRIPT, ...args], { cwd: repo, encoding: "utf8" });
const openSlugs = (ref) => openHotfixes(ref, repo).map((hotfix) => hotfix.slug);

beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), "hotfix-"));
  roots.push(root);
  git(["init", "--bare", "-b", "main", "origin.git"], root);
  git(["clone", "origin.git", "repo"], root);
  repo = join(root, "repo");
  for (const [key, value] of [
    ["user.email", "test@example.test"],
    ["user.name", "Test"],
    ["commit.gpgsign", "false"],
    ["core.hooksPath", "/dev/null"],
  ]) {
    git(["config", key, value], repo);
  }
  git(["switch", "-C", "main"], repo);
  commit("base", "base.txt");
  git(["switch", "-c", "dev"], repo);
  git(["push", "origin", "main", "dev"], repo);
});

after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

test("sans hotfix parti, la promotion passe", () => {
  assert.equal(run("check", "dev").status, 0);
});

test("un hotfix parti bloque la promotion, et le refus dit comment en sortir", () => {
  shipHotfix("panier");
  const result = run("check", "dev");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Hotfix-Repris: panier/u);
});

test("fusionner le hotfix dans dev ne suffit pas", () => {
  const sha = shipHotfix("panier");
  git(["merge", sha], repo);
  assert.deepEqual(openSlugs("dev"), ["panier"]);
});

test("une reprise sans test ne suffit pas ; avec un test, elle éteint la dette", () => {
  shipHotfix("panier");
  commit("fix: au propre\n\nHotfix-Repris: panier", "gateway/b.ts");
  assert.equal(openHotfixes("dev", repo)[0].claimedWithoutTest, true);
  commit("test: au propre\n\nHotfix-Repris: panier", "gateway/__tests__/b.spec.ts");
  assert.deepEqual(openSlugs("dev"), []);
});

test("reprendre « panier-suite » n'éteint pas « panier »", () => {
  shipHotfix("panier");
  commit("fix: x\n\nHotfix-Repris: panier-suite", "gateway/__tests__/b.spec.ts");
  assert.deepEqual(openSlugs("dev"), ["panier"]);
});

test("un hotfix ouvert ne bloque pas le suivant, qui part de lui", () => {
  const first = shipHotfix("panier");
  const result = run("start", "tarif");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(git(["rev-parse", "HEAD"], repo), first);
});

test("sans terminal, rien ne part en production", () => {
  run("start", "panier");
  commit("fix: panier", "gateway/a.ts");
  const result = run("deploy");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /se confirme au clavier/u);
  assert.equal(git(["ls-remote", "--tags", "origin"], repo), "");
});

test("une migration, ou un hotfix en production que la branche oublie, se refuse", () => {
  const migration = ["apps/lfd-api/prisma/migrations/2026_x/migration.sql"];
  assert.match(refusals({ changed: migration, missingBases: [] })[0], /migration/u);
  assert.match(refusals({ changed: ["a"], missingBases: ["abc"] })[0], /git merge abc/u);
  assert.deepEqual(refusals({ changed: ["a"], missingBases: [] }), []);
});

test("les cibles suivent le diff, l'API en premier ; un paquet partagé les touche toutes", () => {
  const names = (changed, wanted = []) => chooseTargets(changed, wanted).map((t) => t.name);
  assert.deepEqual(names(["apps/lfc-ecommerce-frontend/a", "apps/lfd-api/b"]), ["api", "boutique"]);
  assert.equal(names(["packages/x"]).length, 4);
  assert.deepEqual(names(["packages/x"], ["boutique"]), ["boutique"]);
  assert.throws(() => names([], ["prod"]), /cible inconnue/u);
});
