import { ClientOrderReceiptReader } from "../../../domain/ports/client-order-receipt.reader.js";
import { GetOrderReceiptAvailabilityHandler } from "../get-order-receipt-availability.handler.js";
import { GetOrderReceiptAvailabilityQuery } from "../get-order-receipt-availability.query.js";

class OneClientReceipt extends ClientOrderReceiptReader {
  availableTo(orderId: string, userId: string): Promise<boolean | null> {
    return Promise.resolve(userId === "usr_1" ? orderId === "ord_sold" : null);
  }
}

describe("GetOrderReceiptAvailabilityHandler", () => {
  it.each([
    ["usr_1", "ord_sold", true],
    ["usr_1", "ord_waiting", false],
    ["usr_2", "ord_sold", null],
  ])("%s sur %s : %s", async (userId, orderId, expected) => {
    const handler = new GetOrderReceiptAvailabilityHandler(new OneClientReceipt());
    await expect(
      handler.execute(new GetOrderReceiptAvailabilityQuery(userId, orderId)),
    ).resolves.toBe(expected);
  });
});
