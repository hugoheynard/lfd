import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { CompanyAddressNotFoundError } from "../../../domain/errors/account-errors.js";
import {
  InvalidCratePickupSlotError,
  InvalidCratePickupTimeError,
} from "../../../domain/errors/crate-delivery-errors.js";
import { SetDeliveryCrateByStaffCommand } from "../set-delivery-crate-by-staff.command.js";
import { SetDeliveryCrateByStaffHandler } from "../set-delivery-crate-by-staff.handler.js";
import {
  COMPANY_LABEL,
  DELIVERY,
  InMemoryAddresses,
  InMemoryCompanies,
  journalNames,
} from "./member-acts-doubles.js";

/**
 * **La récupération de contenant, par adresse** — le commercial la pose, la
 * change, ou la retire (`null`). Une consigne affichée seulement.
 */
function build() {
  const events = new RecordingPublisher();
  const addresses = new InMemoryAddresses();
  const staff = new SetDeliveryCrateByStaffHandler(
    addresses,
    events,
    new DirectUnitOfWork(),
    journalNames(new InMemoryCompanies(), addresses),
  );
  return { events, addresses, staff };
}

const ADDRESS = { id: "a1", ville: DELIVERY.ville, codePostal: DELIVERY.codePostal };
const NEXT_DAY = {
  mode: "slot",
  pickupTime: "14:00",
  pickupEnd: "16:00",
  pickupDay: "next_day",
} as const;

describe("la récupération de contenant d'une adresse, par le commercial", () => {
  it("se pose puis se retire : un fait chaque fois", async () => {
    const { events, addresses, staff } = build();

    await staff.execute(new SetDeliveryCrateByStaffCommand("c1", "a1", NEXT_DAY));
    expect((await addresses.loadDeliveryBook()).deliveries()[0]?.crateDelivery).toEqual(NEXT_DAY);

    await staff.execute(new SetDeliveryCrateByStaffCommand("c1", "a1", null));

    expect((await addresses.loadDeliveryBook()).deliveries()[0]?.crateDelivery).toBeNull();
    expect(events.traced.map((event) => event.journalFact())).toEqual([
      {
        type: "company.delivery_crate_set",
        subjectType: "company",
        subjectId: "c1",
        payload: { subjectLabel: COMPANY_LABEL, address: ADDRESS, crate: NEXT_DAY },
      },
      {
        type: "company.delivery_crate_set",
        subjectType: "company",
        subjectId: "c1",
        payload: { subjectLabel: COMPANY_LABEL, address: ADDRESS, crate: null },
      },
    ]);
  });

  it("inchangée, rien ne s'écrit ni ne se journalise", async () => {
    const { events, addresses, staff } = build();

    await staff.execute(new SetDeliveryCrateByStaffCommand("c1", "a1", null));

    expect(addresses.writes).toEqual([]);
    expect(events.traced).toEqual([]);
  });

  it("refuse une heure qui n'est pas une heure d'horloge, sans rien écrire", async () => {
    const { staff, addresses } = build();

    await expect(
      staff.execute(
        new SetDeliveryCrateByStaffCommand("c1", "a1", {
          mode: "fixed",
          pickupTime: "25:00",
          pickupEnd: null,
          pickupDay: "same_day",
        }),
      ),
    ).rejects.toBeInstanceOf(InvalidCratePickupTimeError);
    expect(addresses.writes).toEqual([]);
  });

  it("refuse un créneau qui ne finit pas après son début, sans rien écrire", async () => {
    const { staff, addresses } = build();

    await expect(
      staff.execute(
        new SetDeliveryCrateByStaffCommand("c1", "a1", {
          mode: "slot",
          pickupTime: "16:00",
          pickupEnd: "14:00",
          pickupDay: "same_day",
        }),
      ),
    ).rejects.toBeInstanceOf(InvalidCratePickupSlotError);
    expect(addresses.writes).toEqual([]);
  });

  it("ne touche pas une adresse qui n'est pas à cette société", async () => {
    const { staff, addresses } = build();

    await expect(
      staff.execute(new SetDeliveryCrateByStaffCommand("c1", "ailleurs", NEXT_DAY)),
    ).rejects.toBeInstanceOf(CompanyAddressNotFoundError);
    expect(addresses.writes).toEqual([]);
  });
});
