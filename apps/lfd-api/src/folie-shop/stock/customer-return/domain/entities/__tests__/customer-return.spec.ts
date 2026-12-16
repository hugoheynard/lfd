import { OrderLineSale } from "../../../../online-sale/domain/entities/order-line-sale.js";
import { MoreReturnedThanSoldError } from "../../../../online-sale/domain/errors/online-sale-errors.js";
import {
  DuplicateReturnLineError,
  EmptyCustomerReturnError,
} from "../../errors/customer-return-errors.js";
import { CustomerReturn, type JudgedPieces } from "../customer-return.js";

const restocked = { locationId: "o", binId: "w-gen" };
const damaged = { locationId: "q", binId: "q-1" };

function world() {
  const sale = OrderLineSale.leave({
    ...{ orderLineRef: "l-1", locationId: "o", at: new Date(0) },
    pieces: [{ sku: "TEE", quantity: 3 }],
  });
  const receive = (...pieces: readonly JudgedPieces[]) =>
    CustomerReturn.receive({
      ...{ id: "rc-1", reference: "RC-2000-0001", sale, warehouseId: "w", pieces },
      ...{ places: { restocked, damaged }, by: "staff-1", at: new Date(0) },
    });
  return { sale, receive };
}
const pieces = (verdict: JudgedPieces["verdict"], quantity = 1, sku = "TEE"): JudgedPieces => ({
  ...{ sku, verdict, quantity },
});

describe("CustomerReturn — le contrôle d'un retour", () => {
  it("range chaque pièce selon son verdict, et note ce qui est rentré", () => {
    const { sale, receive } = world();
    const received = receive(pieces("restocked"), pieces("damaged"), pieces("lost"));
    expect(received.lines.map(({ place }) => place)).toEqual([restocked, damaged, null]);
    // La perdue n'est pas rentrée : elle peut encore arriver.
    expect(sale.itemOf("TEE").returned).toBe(2);
  });

  it("compte la pièce perdue dans ce que le colis annonçait", () => {
    const { sale, receive } = world();
    expect(() => receive(pieces("restocked", 2), pieces("lost", 2))).toThrow(
      MoreReturnedThanSoldError,
    );
    expect(sale.itemOf("TEE").returned).toBe(0);
  });

  it("refuse un retour vide, et deux fois le même verdict", () => {
    const { receive } = world();
    expect(() => receive()).toThrow(EmptyCustomerReturnError);
    expect(() => receive(pieces("restocked"), pieces("restocked"))).toThrow(
      DuplicateReturnLineError,
    );
  });
});
