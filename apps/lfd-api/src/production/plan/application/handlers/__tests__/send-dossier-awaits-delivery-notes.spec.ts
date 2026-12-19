import { FixedDeliveryNotesBorn } from "../../../../channels/commerce/__tests__/planned-delivery-notes-doubles.js";
import { DossierAwaitsDeliveryNotesError } from "../../../domain/errors/dossier-delivery-notes-errors.js";
import { ProductionDisplaySettings } from "../../../../shared/print/index.js";
import {
  closedDay,
  closure,
  order,
  PAUL,
  retake,
  retakenDay,
  setup,
} from "./send-dossier-scene.js";

/**
 * Régression : à l'arrêt, le dossier partait et s'archivait avant que le
 * commerce ait fait naître les BL ; il restait sans BL à chaque tirage
 * (dossier du 26/11/2026, ORD-20).
 */
describe("le dossier attend tous ses BL avant de partir", () => {
  it("à l'arrêt, ne part pas tant qu'une commande n'a pas son BL, et la livraison est rejouée", async () => {
    const born = new FixedDeliveryNotesBorn(["ord_1"]);
    const { closed, mailer } = setup([PAUL], undefined, { born });

    await expect(closed.handle(closure())).rejects.toBeInstanceOf(DossierAwaitsDeliveryNotesError);
    expect(mailer.sent).toEqual([]);

    born.bear();
    await closed.handle(closure());
    expect(mailer.sent.map((mail) => mail.to)).toEqual(["paul@fournil.fr"]);
  });

  /**
   * Régression : l'arrivée d'un retirage n'a jamais de BL, et le dossier
   * complété l'attendait jusqu'à épuiser ses essais, sans jamais partir.
   */
  it("au retirage, part sans attendre le BL de la commande arrivée", async () => {
    const born = new FixedDeliveryNotesBorn(["ord_2"]);
    const { retaken, mailer } = setup([PAUL], retakenDay(), { born });

    await retaken.handle(retake());
    expect(mailer.sent.map((mail) => mail.to)).toEqual(["paul@fournil.fr"]);
  });

  it("sans destinataire, n'attend rien : il n'y a rien à envoyer", async () => {
    const born = new FixedDeliveryNotesBorn(["ord_1"]);
    const { closed, mailer } = setup([], undefined, { born });

    await closed.handle(closure());
    expect(mailer.sent).toEqual([]);
  });

  it("au format tableau, n'attend pas le BL d'une commande de particulier en retrait", async () => {
    const day = closedDay([order("ord_1", 12), { ...order("ord_2", 2), clientele: "public" }]);
    const born = new FixedDeliveryNotesBorn(["ord_2"]);
    const display = ProductionDisplaySettings.of({
      showSubcategories: false,
      grouping: "shelf",
      dossierPublicPickupLayout: "table",
    });
    const { closed, mailer } = setup([PAUL], day, { born, display });

    await closed.handle(closure());
    expect(mailer.sent.map((mail) => mail.to)).toEqual(["paul@fournil.fr"]);
  });

  it("au format fiches, attend le BL de la même commande", async () => {
    const day = closedDay([{ ...order("ord_1", 2), clientele: "public" }]);
    const born = new FixedDeliveryNotesBorn(["ord_1"]);
    const { closed } = setup([PAUL], day, { born });

    await expect(closed.handle(closure())).rejects.toBeInstanceOf(DossierAwaitsDeliveryNotesError);
  });
});
