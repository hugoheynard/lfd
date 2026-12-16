import { test } from "node:test";
import assert from "node:assert/strict";

import { queryFiltersIn } from "../gates/query-schema.mjs";

const route = (parameter) => `class C { @Get() read(${parameter}) {} }`;
const refused = (source) => queryFiltersIn(source).violations.length;

test("accepte un schéma, sur un filtre nommé comme sur l'ensemble", () => {
  assert.deepEqual(queryFiltersIn(route("@Query(new ZodQuery(s)) q: Q")), {
    checked: 1,
    violations: [],
  });
  assert.equal(refused(route('@Query("jour", new ZodQuery(s)) day: string')), 0);
});

test("refuse un filtre nu, nommé ou non", () => {
  assert.equal(refused(route('@Query("jour") day: string')), 1);
  assert.equal(refused(route("@Query() q: Q")), 1);
});

test("refuse un pipe qui n'est pas un schéma", () => {
  assert.equal(refused(route('@Query("page", ParseIntPipe) page: number')), 1);
});

test("voit les deux filtres d'une même ligne, et donne la ligne", () => {
  const { violations } = queryFiltersIn(
    `\n${route('@Query("from") from: string, @Query("to") to: string')}`,
  );
  assert.deepEqual(
    violations.map(({ line }) => line),
    [2, 2],
  );
});

test("refuse une lecture directe de la requête", () => {
  assert.equal(refused("const q = request.query.day;"), 1);
  assert.equal(refused("const q = req.query;"), 1);
});

test("ignore un commentaire, et un `query` qui n'est pas celui de la requête", () => {
  assert.equal(refused('/** `@Query("jour")` */ const a = 1;'), 0);
  assert.equal(refused("const a = handler.query;"), 0);
});

test("sur une surface de l'équipe, refuse un filtre pris par son nom ou tolérant", () => {
  const staff = (parameter) => `@AdminSurface("ops")\n${route(parameter)}`;
  assert.equal(refused(staff("@Query(new ZodQuery(s)) q: Q")), 0);
  assert.equal(refused(staff('@Query("jour", new ZodQuery(s)) day: string')), 1);
  assert.equal(refused(staff("@Query(new ZodPublicQuery(s)) q: Q")), 1);
  assert.equal(refused(route("@Query(new ZodPublicQuery(s)) q: Q")), 0);
});
