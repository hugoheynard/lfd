import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { OrderOpening, type OrderOpeningState } from "../order-opening.js";
import { OrderOpeningUpdatedEvent } from "../order-opening.events.js";
import type { ChosenOperation } from "../public-operation-choice.js";

const AT = new Date(0);
const AUTHOR = { staffUserId: "staff_agent", name: "Camille Durand", role: "commercial" };
const KEY = "galette-2027";
const EVERYTHING: OrderOpeningState = {
  ordersOpenToB2b: true,
  ordersOpenToB2c: false,
  firstServiceDayB2b: null,
  firstServiceDayB2c: null,
  b2cOperationKey: null,
};
const GALETTE_ONLY: OrderOpeningState = { ...EVERYTHING, b2cOperationKey: KEY };
const GALETTE: ChosenOperation = {
  name: "Galette des rois",
  archived: false,
  hidden: false,
  reachesPublic: true,
};

function pose(
  current: OrderOpeningState,
  patch: { readonly b2cOperationKey?: string | null; readonly ordersOpenToB2c?: boolean },
  operation?: ChosenOperation | null,
): OrderOpening {
  return OrderOpening.pose({
    current,
    patch,
    at: AT,
    author: AUTHOR,
    ...(operation === undefined ? {} : { operation }),
  });
}

function codeOf(attempt: () => unknown): string | null {
  try {
    attempt();
    return null;
  } catch (error) {
    return error instanceof BusinessError ? error.code : null;
  }
}

describe("OrderOpening.pose — une opération seule pour les particuliers", () => {
  it("la pose sans ouvrir les commandes", () => {
    const settings = pose(EVERYTHING, { b2cOperationKey: KEY }, GALETTE);

    expect(settings.b2cOperationKey).toBe(KEY);
    expect(settings.ordersOpenToB2c).toBe(false);
    expect(settings.changes(EVERYTHING)).toBe(true);
  });

  it("`null` rend tout le catalogue", () => {
    expect(pose(GALETTE_ONLY, { b2cOperationKey: null }).b2cOperationKey).toBeNull();
  });

  /** Un écran qui ne connaît pas le champ ne l'envoie pas : il n'efface rien. */
  it("un patch qui ne la nomme pas la garde", () => {
    expect(pose(GALETTE_ONLY, { ordersOpenToB2c: true }).b2cOperationKey).toBe(KEY);
  });

  it("redire le choix en place ne le rejuge pas et ne change rien", () => {
    const replayed = pose(GALETTE_ONLY, { b2cOperationKey: KEY }, { ...GALETTE, archived: true });

    expect(replayed.changes(GALETTE_ONLY)).toBe(false);
  });

  it.each([
    ["inconnue", null, "unknown", "Rechargez la page"],
    ["archivée", { ...GALETTE, archived: true }, "archived", "est archivée"],
    ["masquée", { ...GALETTE, hidden: true }, "hidden", "Affichez-la dans Opérations"],
    ["réservée aux pros", { ...GALETTE, reachesPublic: false }, "pro_only", "Ouvrez-la"],
  ])("refuse une opération %s, avec le geste de sortie", (_case, operation, refusal, gesture) => {
    const attempt = () => pose(EVERYTHING, { b2cOperationKey: KEY }, operation);

    expect(attempt).toThrow(gesture);
    expect(codeOf(attempt)).toBe(`order_opening.public_operation_${refusal}`);
  });
});

describe("OrderOpeningUpdatedEvent — l'opération montrée seule", () => {
  const payloadOf = (settings: OrderOpening, previous: OrderOpeningState) =>
    new OrderOpeningUpdatedEvent(settings, previous).journalFact().payload;

  it("dit celle qu'on pose et celle qu'elle remplace", () => {
    expect(
      payloadOf(pose(EVERYTHING, { b2cOperationKey: KEY }, GALETTE), EVERYTHING),
    ).toMatchObject({ b2cOperationKey: KEY, previous: { b2cOperationKey: null } });
    expect(payloadOf(pose(GALETTE_ONLY, { b2cOperationKey: null }), GALETTE_ONLY)).toMatchObject({
      b2cOperationKey: null,
      previous: { b2cOperationKey: KEY },
    });
  });

  it("n'en parle pas quand il n'y en a jamais eu", () => {
    const payload = payloadOf(pose(EVERYTHING, { ordersOpenToB2c: true }), EVERYTHING);

    expect(Object.keys(payload)).not.toContain("b2cOperationKey");
  });
});
