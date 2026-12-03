import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { LegalEntities } from "../../../../../legal-entities/channels/gestures/legal-entities.js";
import { EntityCollectionSettings } from "../../../domain/entities/entity-collection-settings.js";
import { openedSettingsFor } from "../../__tests__/entity-settings-doubles.js";
import { declaredEntity, FixedIdentities } from "../../__tests__/legal-entity-doubles.js";
import { RecordingIssuerOpening } from "../../../../../invoicing/channels/__tests__/issuer-opening-doubles.js";
import { DeclareLegalEntityHandler } from "../declare-legal-entity.handler.js";
import { DeclareLegalEntityCommand, SetPreNotificationCommand } from "../legal-entity-commands.js";
import { SetPreNotificationHandler } from "../set-pre-notification.handler.js";

/**
 * **Une saisie rejouée ne refait rien** — la déclaration et les réglages de
 * l'entité émettrice. Un double clic ou un réseau qui rejoue la même requête
 * trouve la valeur déjà posée : ni écriture, ni fait au journal de plus.
 */
const NOW = new Date("2026-09-10T09:00:00.000Z");
const ADDRESS = {
  line1: "12 rue du Fournil",
  line2: "",
  postalCode: "73000",
  city: "Chambéry",
  countryCode: "FR",
};

/** Le geste de déclaration du bloc, qui compte ses passages. */
class CountingDeclarations extends LegalEntities {
  calls = 0;

  declare(): Promise<{ id: string; name: string }> {
    this.calls += 1;
    return Promise.resolve({ id: `le_${String(this.calls)}`, name: "Les Tommeuses" });
  }
}

function world() {
  const identities = new FixedIdentities(
    declaredEntity({ id: "le1" }),
    declaredEntity({ id: "le2" }),
  );
  const { settings } = openedSettingsFor("le1");
  const issuers = new RecordingIssuerOpening();
  settings.rows.set("le2", EntityCollectionSettings.openFor("le2"));
  return {
    identities,
    issuers,
    settings,
    events: new RecordingPublisher(),
    clock: new FixedClock(NOW),
    uow: new DirectUnitOfWork(),
  };
}

describe("La fiche de l'entité — une saisie rejouée", () => {
  /**
   * Régression : un double clic sur « Déclarer » finissait en refus (SIREN
   * déjà déclaré) sur le second envoi, après un succès.
   */
  it("la même clé rend la même entité, sans en déclarer une seconde", async () => {
    const w = world();
    const entities = new CountingDeclarations();
    const handler = new DeclareLegalEntityHandler(
      entities,
      w.issuers,
      w.settings,
      w.uow,
      inMemoryIntents(),
    );
    const command = new DeclareLegalEntityCommand(
      {
        name: "Les Tommeuses",
        legalForm: "SAS",
        siren: "552100554",
        rcs: "",
        shareCapitalCents: 100_000,
        vatNumber: "",
        address: ADDRESS,
      },
      "staff_a",
      "cle-1",
    );

    const first = await handler.execute(command);
    const replay = await handler.execute(command);

    expect(replay).toBe(first);
    expect(entities.calls).toBe(1);
  });

  /** Régression : le même délai rejoué rejournalisait le changement. */
  it("le même délai de pré-notification rejoué ne rejournalise pas", async () => {
    const w = world();
    const handler = new SetPreNotificationHandler(
      w.identities,
      w.settings,
      w.clock,
      w.events,
      w.uow,
    );

    await handler.execute(new SetPreNotificationCommand("le1", 10));
    await handler.execute(new SetPreNotificationCommand("le1", 10));

    expect(w.events.traced).toHaveLength(1);
  });
});
