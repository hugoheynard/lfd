import type { CustomerReturn } from "../entities/customer-return.js";

/** Le port d'écriture d'un retour client : il s'écrit une fois. */
export abstract class CustomerReturnRepository {
  abstract add(customerReturn: CustomerReturn): Promise<void>;
}
