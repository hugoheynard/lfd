import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { IncomingSupplyReader } from "../../../purchasing/channels/index.js";
import { PreorderReader, type OpenPreorderQuota } from "../domain/ports/preorder.reader.js";

export class ListPreorderQuotasQuery {}

/** Un contingent ouvert, face à ce qui arrive. */
export interface PreorderQuotaView extends Omit<
  OpenPreorderQuota,
  "warehouseId" | "warehouseName"
> {
  readonly article: Labelled<OpenPreorderQuota>["article"];
  readonly warehouse: { readonly id: string; readonly name: string };
  /** Les pièces déjà précommandées : la somme de `waiting`. */
  readonly reserved: number;
  /** Ce qui arrive à l'entrepôt qui héberge l'en-ligne. */
  readonly incoming: number;
  /** Le premier jour d'arrivée prévu ; `null` : rien n'arrive plus. */
  readonly expectedOn: string | null;
  /** Le contingent dépasse l'à venir : des clients comptent sur des pièces qui n'arrivent plus. */
  readonly overpromised: boolean;
}

/** Les contingents ouverts, et qui compte dessus (`plan-stock.md`, § 7.2). */
@QueryHandler(ListPreorderQuotasQuery)
export class ListPreorderQuotasHandler implements IQueryHandler<
  ListPreorderQuotasQuery,
  readonly PreorderQuotaView[]
> {
  constructor(
    private readonly preorders: PreorderReader,
    private readonly supply: IncomingSupplyReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute(): Promise<readonly PreorderQuotaView[]> {
    const open = await this.preorders.open();
    const [supply, label] = await Promise.all([
      this.supply.incomingOf([...new Set(open.map(({ sku }) => sku))]),
      articleLabeller(this.catalogue, open),
    ]);
    return open.map(({ warehouseId, warehouseName, ...quota }) => {
      const coming = (supply.get(quota.sku) ?? []).filter((one) => one.warehouseId === warehouseId);
      const incoming = coming.reduce((sum, { pieces }) => sum + pieces, 0);
      return {
        ...label(quota),
        warehouse: { id: warehouseId, name: warehouseName },
        reserved: quota.waiting.reduce((sum, { pieces }) => sum + pieces, 0),
        incoming,
        expectedOn: coming.map(({ expectedOn }) => expectedOn).sort()[0] ?? null,
        overpromised: quota.cap > incoming,
      };
    });
  }
}
