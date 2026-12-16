import { returnedValue, returnPosting } from "../return-posting.js";

/** Découpe un retour complet en colis, et rend la valeur de chacun. */
function split(valueMillicents: bigint, quantity: number, parcels: readonly number[]): bigint[] {
  let returned = 0;
  return parcels.map((pieces) => {
    const value = returnedValue({ quantity, returned, valueMillicents }, pieces);
    returned += pieces;
    return value;
  });
}
const sum = (values: readonly bigint[]): bigint => values.reduce((total, one) => total + one, 0n);

describe("La valeur d'un retour client", () => {
  it.each([
    [10_001n, 7, [1, 1, 2, 2, 1]],
    [1n, 3, [1, 1, 1]],
    // Arrondir pièce par pièce rendrait ici trois fois 1 pour 2 sortis.
    [2n, 4, [1, 1, 1, 1]],
    [0n, 2, [1, 1]],
    [999_999_999_999_999_999n, 13, [5, 8]],
  ] as const)(
    "%s millicentimes pour %s pièces, rendues en %j : le compte exact",
    (value, quantity, parcels) => {
      const values = split(value, quantity, parcels);
      expect(sum(values)).toBe(value);
      expect(values.every((one) => one >= 0n)).toBe(true);
    },
  );

  it("tout d'un coup rend tout, et un seul colis au prorata arrondi", () => {
    expect(split(10_001n, 7, [7])).toEqual([10_001n]);
    expect(split(10_001n, 7, [1])).toEqual([1_429n]);
    expect(split(10_001n, 7, [3])).toEqual([4_286n]);
  });

  it("une pièce perdue n'écrit rien ; deux verdicts du même article se suivent dans le cumul", () => {
    const place = { locationId: "o", binId: "w-gen" };
    const quarantine = { locationId: "q", binId: "q-1" };
    const lines = returnPosting(
      [
        { sku: "TEE", verdict: "restocked", quantity: 1, place },
        { sku: "TEE", verdict: "lost", quantity: 1, place: null },
        { sku: "TEE", verdict: "damaged", quantity: 2, place: quarantine },
      ],
      () => ({ quantity: 3, returned: 0, valueMillicents: 100n }),
    );
    expect(
      lines.map(({ reason, quantity, valueMillicents }) => [reason, quantity, valueMillicents]),
    ).toEqual([
      ["customer_return", 1, 33n],
      ["return_damaged", 2, 67n],
    ]);
    expect(lines[1]?.place).toEqual(quarantine);
  });
});
