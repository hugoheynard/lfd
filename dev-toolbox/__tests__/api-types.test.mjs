import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import ts from "typescript";

import { findFaults, lowered, verdict } from "../gates/api-types.mjs";

/** Un dépôt minuscule : un faux paquet de contrats, un faux HttpClient, un écran. */
function faultsOf(screen) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "api-types-")));
  mkdirSync(join(root, "packages/contracts/shared/src"), { recursive: true });
  mkdirSync(join(root, "app"), { recursive: true });
  writeFileSync(
    join(root, "packages/contracts/shared/src/index.ts"),
    `export interface OrderView { readonly id: string }
     export interface OrderPayload { readonly note: string }
     type Infer<T> = T;
     export type CreatedView = Infer<{ readonly id: string }>;`,
  );
  writeFileSync(
    join(root, "app/http.ts"),
    `export class HttpClient {
       get<T = Object>(url: string, options?: object): T { throw new Error(url); }
       post<T = Object>(url: string, body: unknown, options?: object): T { throw new Error(url); }
     }`,
  );
  writeFileSync(
    join(root, "app/local.ts"),
    `export type { OrderView as Order } from "../packages/contracts/shared/src/index";`,
  );
  const file = join(root, "app/screen.ts");
  writeFileSync(
    file,
    `import { HttpClient } from "./http";
     import type { CreatedView, OrderPayload, OrderView } from "../packages/contracts/shared/src/index";
     import type { Order } from "./local";
     interface LocalView { readonly id: string }
     declare const http: HttpClient;
     declare const payload: OrderPayload;
     ${screen}`,
  );
  const program = ts.createProgram([file], {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
  });
  return findFaults(program, [file], root).map((f) => f.message);
}

test("une réponse et un corps typés par le contrat passent", () => {
  assert.deepEqual(faultsOf(`http.post<OrderView>("/o", payload);`), []);
  assert.deepEqual(
    faultsOf(`http.post<CreatedView>("/o", { note: "x" } satisfies OrderPayload);`),
    [],
  );
  assert.deepEqual(faultsOf(`http.get<readonly OrderView[]>("/o");`), []);
  assert.deepEqual(faultsOf(`http.get<Record<string, OrderView>>("/o");`), []);
  assert.deepEqual(faultsOf(`http.get<Order>("/o");`), [], "un ré-export local d'un contrat");
});

test("void, un fichier et un corps vide passent", () => {
  assert.deepEqual(faultsOf(`http.post<void>("/o", {});`), []);
  assert.deepEqual(faultsOf(`http.post<void>("/o", null);`), []);
  assert.deepEqual(faultsOf(`http.get("/f.pdf", { responseType: 'blob' });`), []);
  assert.deepEqual(faultsOf(`http.post<void>("/f", new FormData());`), []);
});

test("le JSON.stringify d'un corps de contrat passe, celui d'un littéral non", () => {
  assert.deepEqual(faultsOf(`http.post<void>("/o", JSON.stringify(payload));`), []);
  assert.equal(faultsOf(`http.post<void>("/o", JSON.stringify({ note: "x" }));`).length, 1);
});

test("un appel sans type de réponse est refusé", () => {
  assert.equal(faultsOf(`http.get("/o");`).length, 1);
});

test("un type déclaré dans le front, un objet anonyme ou un string nu sont refusés", () => {
  assert.equal(faultsOf(`http.get<LocalView>("/o");`).length, 1);
  assert.equal(faultsOf(`http.get<{ id: string }>("/o");`).length, 1);
  assert.equal(faultsOf(`http.get<string>("/o");`).length, 1);
});

/**
 * Régression : un corps assemblé par l'écran (littéral, variable inférée)
 * passait, puisque seule la réponse était lue.
 */
test("un corps littéral ou inféré est refusé", () => {
  assert.equal(faultsOf(`http.post<void>("/o", { note: "x" });`).length, 1);
  assert.equal(faultsOf(`const body = { note: "x" }; http.post<void>("/o", body);`).length, 1);
});

test("la dette : un fichier qui gagne échoue, un fichier qui perd doit baisser", () => {
  assert.deepEqual(verdict({ "a.ts": 3 }, { "a.ts": 3 }), { over: [], stale: [] });
  assert.deepEqual(verdict({ "a.ts": 4, "b.ts": 1 }, { "a.ts": 3 }), {
    over: ["a.ts", "b.ts"],
    stale: [],
  });
  assert.deepEqual(verdict({ "a.ts": 1 }, { "a.ts": 3, "c.ts": 2 }), {
    over: [],
    stale: ["a.ts", "c.ts"],
  });
});

test("la dette réécrite ne monte jamais et oublie les fichiers propres", () => {
  assert.deepEqual(lowered({ "a.ts": 5, "b.ts": 0, "n.ts": 9 }, { "a.ts": 3, "b.ts": 2 }), {
    "a.ts": 3,
  });
});
