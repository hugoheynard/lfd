import { z } from "zod";

import {
  changes,
  count,
  fact,
  localizedText,
  payload,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";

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

/** Un geste sur une fiche de société : un lieu, un thème. Sa société l'accompagne. */
const onRecord = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntityId: z.string().min(1),
      legalEntity: z.string().nullable(),
      ...extra,
    }),
  );

export const FOLIE_EVENT_FACTS = {
  "folie_event_company_access.granted": onAccess(),
  "folie_event_company_access.revoked": onAccess(),
  "folie_event_venue.declared": onRecord(),
  "folie_event_venue.details_changed": onRecord({
    changes: changes({ name: z.string(), address: z.string(), maxAttendance: count() }),
  }),
  "folie_event_venue.archived": onRecord(),
  "folie_event_venue.restored": onRecord(),
  "folie_event_theme.declared": onRecord(),
  "folie_event_theme.details_changed": onRecord({
    changes: changes({
      name: z.string(),
      posterUrl: z.string().nullable(),
      text: localizedText().nullable(),
    }),
  }),
  "folie_event_theme.archived": onRecord(),
  "folie_event_theme.restored": onRecord(),
} as const satisfies JournalFactFamily;
