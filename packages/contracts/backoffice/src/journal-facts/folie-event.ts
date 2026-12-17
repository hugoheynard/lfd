import { z } from "zod";

import { fact, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Folie Event** — la billetterie événementielle
 * (`documentation/folie-event/plan-e1.md`). Écrits par les handlers de
 * `folie-event/`, par `journal.append`, dans la transaction du geste.
 *
 * Le préfixe `folie_event_` range ces faits sous l'application.
 */

/**
 * Le sujet est la PERSONNE, citée par son nom ; la société par son identifiant
 * et sa raison sociale, figée à l'écriture. `null` : son nom n'est plus connu.
 */
const onAccess = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntityId: z.string().min(1),
      legalEntity: z.string().nullable(),
    }),
  );

export const FOLIE_EVENT_FACTS = {
  "folie_event_company_access.granted": onAccess(),
  "folie_event_company_access.revoked": onAccess(),
} as const satisfies JournalFactFamily;
