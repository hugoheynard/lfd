import {
  articleLabeller,
  type VariantClassificationReader,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import type { CustomerReturnDetail } from "../domain/ports/customer-return.reader.js";

/** Un retour client, ses articles nommés. */
export type CustomerReturnView = WithLabelled<CustomerReturnDetail, "lines">;

/** Nomme les articles de ces retours en une lecture du catalogue. */
export async function customerReturnViews(
  catalogue: VariantClassificationReader,
  returns: readonly CustomerReturnDetail[],
): Promise<readonly CustomerReturnView[]> {
  const label = await articleLabeller(
    catalogue,
    returns.flatMap(({ lines }) => lines),
  );
  return returns.map((one) => ({ ...one, lines: one.lines.map(label) }));
}
