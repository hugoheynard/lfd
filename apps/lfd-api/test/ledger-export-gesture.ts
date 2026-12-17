import type { LedgerExportsView } from "@lfd/backoffice-contracts";

import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

type Staff = ReturnType<E2eContext["asSub"]>;

const LEDGER_EXPORTS = "/admin/accounting/ledger-exports";

export async function ledgerExports(staff: Staff): Promise<LedgerExportsView> {
  return jsonBody<LedgerExportsView>(await staff.get(LEDGER_EXPORTS).expect(200));
}

/** Génère le fichier de la société — le premier jusqu'à `upTo`, ou à sa dernière pièce — et le lit. */
export async function exportedCsv(
  staff: Staff,
  legalEntityId: string,
  upTo?: string,
): Promise<string> {
  const { entities } = await ledgerExports(staff);
  const last = entities.find((one) => one.legalEntityId === legalEntityId)?.startChoices?.at(-1);
  const bound = upTo ?? last;
  const created = await staff
    .post(LEDGER_EXPORTS)
    .set(INTENT_KEY, freshIntent())
    .send({ legalEntityId, ...(bound === undefined ? {} : { upTo: bound }) })
    .expect(201);
  return fileCsv(staff, jsonBody<{ id: string }>(created).id);
}

export async function fileCsv(staff: Staff, exportId: string): Promise<string> {
  const response = await staff.get(`${LEDGER_EXPORTS}/${exportId}/file`).expect(200);
  expect(response.headers["content-type"]).toContain("text/csv");
  return response.text;
}
