/**
 * E2E des **ouvertures de compte au comptoir**
 * (`documentation/comptes-client/plan-comptes-du-comptoir.md`, § 3.8) : le
 * réglage lu en base, posé par sa route, et le refus de l'ouverture quand il
 * est désactivé.
 */
import type { CounterOpeningSettingsView, CounterOpeningsView } from "@lfd/backoffice-contracts";

import { staff, useCollectionReturnScene } from "./collection-returns-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const SETTINGS = "/admin/counter-opening-settings";
const OPENINGS = "/admin/counter/openings";

useCollectionReturnScene();

function open(intent = freshIntent()) {
  return staff()
    .post("/admin/counter/accounts")
    .set(INTENT_KEY, intent)
    .send({
      enseigne: "Kiosque du Quai",
      contact: {
        firstName: "Camille",
        lastName: "Rousseau",
        email: "camille@kiosque.test",
        phone: "06 12 34 56 78",
      },
      identitySeen: true,
    });
}

describe("les ouvertures de compte au comptoir", () => {
  it("les deux ouverts tant que personne n'a rien réglé", async () => {
    const view = jsonBody<CounterOpeningSettingsView>(await staff().get(SETTINGS).expect(200));
    expect(view).toEqual({
      counterAccountsEnabled: true,
      prospectsEnabled: true,
      updatedAt: null,
      updatedByStaffId: null,
      updatedByName: null,
    });
  });

  it("désactivé : l'ouverture est refusée, un rejeu rend le compte, et réactivé elle repasse", async () => {
    const before = freshIntent();
    const opened = jsonBody<{ id: string }>(await open(before).expect(201));

    await staff()
      .put(SETTINGS)
      .send({ counterAccountsEnabled: false, prospectsEnabled: true })
      .expect(204);
    const openings = jsonBody<CounterOpeningsView>(await staff().get(OPENINGS).expect(200));
    expect(openings).toEqual({ counterAccountsEnabled: false, prospectsEnabled: true });
    const settings = jsonBody<CounterOpeningSettingsView>(await staff().get(SETTINGS).expect(200));
    expect(settings.updatedAt).not.toBeNull();
    expect(settings.updatedByStaffId).not.toBeNull();

    const refused = await open().expect(409);
    expect(refused.body).toMatchObject({ code: "account.counter_account.opening_disabled" });
    expect(jsonBody<{ id: string }>(await open(before).expect(201)).id).toBe(opened.id);

    await staff()
      .put(SETTINGS)
      .send({ counterAccountsEnabled: true, prospectsEnabled: true })
      .expect(204);
    await open().expect(201);
  });
});
