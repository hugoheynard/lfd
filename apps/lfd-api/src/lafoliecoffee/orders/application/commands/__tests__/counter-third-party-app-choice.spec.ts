import {
  ThirdPartyAppListedError,
  ThirdPartyAppNotProposedError,
} from "../../../domain/errors/third-party-settlement-errors.js";
import { EstimateParticularOrderAtCounterQuery } from "../../queries/estimate-particular-order-at-counter.query.js";
import { PlaceParticularOrderAtCounterCommand } from "../place-particular-order-at-counter.command.js";
import { LISTED_APPS, STAFF, counterPayload, counterScene } from "./counter-particular-scene.js";

/**
 * **L'application tierce choisie à la saisie du comptoir**
 * (`commande-particulier-reglee-en-boutique.md`, § 8.2) : dans la liste, son nom
 * copié ; en « Autre », un nom libre qui n'est pas celui d'une application
 * proposée.
 */

const KEY = "0b6f1c1e-8d1f-4c7a-9a55-6d1c2b7e9f01";
const [LISTED] = LISTED_APPS;

describe("l'application tierce choisie à la saisie", () => {
  it("choisie dans la liste : son id, et son nom copié — le nom envoyé est ignoré", async () => {
    const { handler, placed } = counterScene();

    await handler.execute(
      new PlaceParticularOrderAtCounterCommand(
        STAFF,
        counterPayload({
          settlement: {
            venue: "third_party_app",
            appId: LISTED.id,
            appName: "autre chose",
            orderReference: "DR-42",
          },
        }),
        KEY,
      ),
    );

    expect(placed[0]).toMatchObject({
      settlementVenue: "third_party_app",
      thirdPartyAppId: LISTED.id,
      thirdPartyAppName: LISTED.name,
      thirdPartyOrderReference: "DR-42",
    });
  });

  it("refuse une application qui n'est plus proposée, avant toute écriture", async () => {
    const { handler, placed } = counterScene();

    await expect(
      handler.execute(
        new PlaceParticularOrderAtCounterCommand(
          STAFF,
          counterPayload({ settlement: { venue: "third_party_app", appId: "app_archivee" } }),
          KEY,
        ),
      ),
    ).rejects.toThrow(ThirdPartyAppNotProposedError);
    expect(placed).toEqual([]);
  });

  it("🔴 refuse en « Autre » le nom d'une application de la liste, sans casse ni espaces", async () => {
    const { handler, placed } = counterScene();

    await expect(
      handler.execute(
        new PlaceParticularOrderAtCounterCommand(
          STAFF,
          counterPayload({ settlement: { venue: "third_party_app", appName: "  deliveROO " } }),
          KEY,
        ),
      ),
    ).rejects.toThrow(/Deliveroo » est dans la liste des applications tierces : choisissez-la/u);
    expect(placed).toEqual([]);
  });

  it("l'estimation refuse le même nom, avant que l'équipe ne valide", async () => {
    const { estimator } = counterScene();

    await expect(
      estimator.execute(
        new EstimateParticularOrderAtCounterQuery(
          STAFF,
          counterPayload({ settlement: { venue: "third_party_app", appName: "Deliveroo" } }),
        ),
      ),
    ).rejects.toThrow(ThirdPartyAppListedError);
  });
});
