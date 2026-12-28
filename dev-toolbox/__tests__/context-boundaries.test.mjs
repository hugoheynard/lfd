// node --test dev-toolbox/__tests__/context-boundaries.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { judgeImport } from "../gates/context-boundaries.mjs";

test("staff, production et b2b demandent un e-mail par mail/channels/requests/", () => {
  for (const from of [
    "staff/invitations/application/open-staff-access.service.ts",
    "production/application/close-day.ts",
    "lafoliecoffee/orders/application/commands/place-order.handler.ts",
  ]) {
    const depth = from.split("/").length - 1;
    const specifier = `${"../".repeat(depth)}mail/channels/requests/mail-requests.js`;
    assert.deepEqual(judgeImport(from, specifier), { kind: "ok" }, from);
  }
});

test("un import de mail hors de son canal échoue", () => {
  const verdict = judgeImport("lafoliecoffee/orders/x.ts", "../../mail/templates/order-placed.js");
  assert.equal(verdict.kind, "off-surface");
  assert.equal(verdict.surface, "mail/channels/");
});

test("ops n'atteint pas mail", () => {
  assert.equal(
    judgeImport("ops/health/x.ts", "../../mail/channels/requests/x.js").kind,
    "forbidden",
  );
});

test("mail n'atteint pas b2b", () => {
  assert.equal(
    judgeImport("mail/delivery/x.ts", "../../lafoliecoffee/orders/x.js").kind,
    "forbidden",
  );
});

test("mail atteint staff pour l'autorisation de l'éditeur, et la plateforme", () => {
  assert.equal(judgeImport("mail/editor/x.ts", "../../staff/permissions/x.js").kind, "ok");
  assert.equal(judgeImport("mail/editor/x.ts", "../../platform/mailer/x.js").kind, "ok");
});

test("platform n'atteint pas mail, la racine si", () => {
  assert.equal(
    judgeImport("platform/x/y.ts", "../../mail/channels/requests/x.js").kind,
    "forbidden",
  );
  assert.equal(judgeImport("appBootstrap/x.ts", "../mail/templates/x.js").kind, "ok");
});

test("les surfaces existantes tiennent toujours", () => {
  assert.equal(judgeImport("lafoliecoffee/a/x.ts", "../../pim/catalogue/x.js").kind, "off-surface");
  assert.equal(
    judgeImport("lafoliecoffee/a/x.ts", "../../pim/channels/b2b-platform/x.js").kind,
    "ok",
  );
  assert.equal(
    judgeImport("production/a/x.ts", "../../lafoliecoffee/orders/x.js").kind,
    "forbidden",
  );
});

test("invoicing lit la société et le règlement par leurs canaux seulement", () => {
  const from = "invoicing/invoice/application/issue-invoice.ts";
  assert.equal(judgeImport(from, "../../../legal-entities/channels/readings/x.js").kind, "ok");
  assert.equal(judgeImport(from, "../../../payment/channels/requests/x.js").kind, "ok");
  assert.equal(judgeImport(from, "../../../payment/card/domain/x.js").kind, "off-surface");
});

test("invoicing n'importe aucun bloc métier, ni mail", () => {
  const from = "invoicing/invoice/application/issue-invoice.ts";
  for (const target of ["lafoliecoffee/accounting/x.js", "mail/channels/requests/x.js"]) {
    assert.equal(judgeImport(from, `../../../${target}`).kind, "forbidden", target);
  }
});

test("le commerce atteint invoicing par son canal seulement", () => {
  const from = "lafoliecoffee/accounting/application/x.ts";
  assert.equal(judgeImport(from, "../../../invoicing/channels/requests/x.js").kind, "ok");
  assert.equal(judgeImport(from, "../../../invoicing/invoice/domain/x.js").kind, "off-surface");
  assert.equal(judgeImport("production/x.ts", "../invoicing/channels/x.js").kind, "forbidden");
});

test("folie-shop atteint le socle, la plateforme et la médiathèque par ses canaux", () => {
  const from = "folie-shop/catalogue/product/media/x.ts";
  assert.equal(judgeImport(from, "../../../../staff/permissions/x.js").kind, "ok");
  assert.equal(judgeImport(from, "../../../../platform/journal/x.js").kind, "ok");
  assert.equal(judgeImport(from, "../../../../media/channels/carriers/x.js").kind, "ok");
  assert.equal(judgeImport(from, "../../../../media/library/x.js").kind, "off-surface");
});

test("lafoliecoffee et folie-shop ne s'importent dans aucun sens", () => {
  assert.equal(
    judgeImport("folie-shop/catalogue/x.ts", "../../lafoliecoffee/orders/x.js").kind,
    "forbidden",
  );
  assert.equal(
    judgeImport("lafoliecoffee/orders/x.ts", "../../folie-shop/catalogue/x.js").kind,
    "forbidden",
  );
  for (const target of ["pim/channels/x.js", "payment/channels/x.js", "mail/channels/x.js"]) {
    assert.equal(judgeImport("folie-shop/x.ts", `../${target}`).kind, "forbidden", target);
  }
});

test("seules la racine et dev importent folie-shop", () => {
  assert.equal(judgeImport("appBootstrap/x.ts", "../folie-shop/folie-shop.module.js").kind, "ok");
  assert.equal(judgeImport("dev/x.ts", "../folie-shop/x.js").kind, "ok");
  for (const from of ["media/x.ts", "staff/x.ts", "platform/x.ts", "pim/x.ts"]) {
    assert.equal(judgeImport(from, "../folie-shop/x.js").kind, "forbidden", from);
  }
});

test("folie-event n'atteint que le socle et la plateforme, et seule la racine l'importe", () => {
  assert.equal(judgeImport("folie-event/x.ts", "../staff/x.js").kind, "ok");
  assert.equal(judgeImport("folie-event/x.ts", "../platform/x.js").kind, "ok");
  assert.equal(
    judgeImport("folie-event/x.ts", "../media/channels/carriers/media-carriers.js").kind,
    "ok",
  );
  for (const target of ["events/x.js", "folie-shop/x.js", "lafoliecoffee/x.js"]) {
    assert.equal(judgeImport("folie-event/x.ts", `../${target}`).kind, "forbidden", target);
  }
  assert.equal(judgeImport("appBootstrap/x.ts", "../folie-event/x.js").kind, "ok");
  for (const from of ["events/x.ts", "folie-shop/x.ts", "lafoliecoffee/x.ts"]) {
    assert.equal(judgeImport(from, "../folie-event/x.js").kind, "forbidden", from);
  }
});

test("le commerce atteint events par son canal commerce seulement, et jamais l'inverse", () => {
  const from = "lafoliecoffee/account/infrastructure/x.ts";
  assert.equal(judgeImport(from, "../../../events/channels/commerce/index.js").kind, "ok");
  assert.equal(judgeImport(from, "../../../events/channels/production/x.js").kind, "off-surface");
  assert.equal(judgeImport(from, "../../../events/event/domain/x.js").kind, "off-surface");
  assert.equal(
    judgeImport("events/event/x.ts", "../../lafoliecoffee/account/x.js").kind,
    "forbidden",
  );
});
