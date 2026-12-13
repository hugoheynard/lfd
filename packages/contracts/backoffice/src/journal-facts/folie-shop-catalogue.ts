import { z } from "zod";

import { count, fact, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Le catalogue de la Folie Shop** — les grilles de tailles et les couleurs
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.1, § 5.2 et § 6.1).
 * Écrits par les handlers de `folie-shop/catalogue/reference/`, par
 * `journal.append`, dans la transaction du geste.
 *
 * Le préfixe `folie_shop_` range ces faits sous l'application : le catalogue
 * impose la forme `sujet.verbe` (un seul point), le sujet porte donc le bloc.
 * Une grille ou une couleur s'y cite par son nom français figé à l'écriture
 * (`subjectLabel`), une taille par son code.
 */

/** Un fait qui ne dit que son sujet. */
const named = () => fact(payload({ subjectLabel: subjectLabel() }));

/** Un avant / après en texte : un nom, une couleur, un ordre de tailles. */
const change = () =>
  fact(payload({ subjectLabel: subjectLabel(), from: z.string(), to: z.string() }));

/** Un geste sur une taille de la grille, citée par son code. */
const onSize = () => fact(payload({ subjectLabel: subjectLabel(), code: z.string().min(1) }));

export const FOLIE_SHOP_CATALOGUE_FACTS = {
  "folie_shop_size_chart.declared": fact(payload({ subjectLabel: subjectLabel(), count: count() })),
  "folie_shop_size_chart.renamed": change(),
  "folie_shop_size_chart.size_added": onSize(),
  /** `from` et `to` : les codes dans l'ordre, séparés par une virgule. */
  "folie_shop_size_chart.sizes_reordered": change(),
  "folie_shop_size_chart.size_retired": onSize(),
  "folie_shop_size_chart.size_restored": onSize(),
  "folie_shop_size_chart.measurements_set": fact(
    payload({ subjectLabel: subjectLabel(), code: z.string().min(1), count: count() }),
  ),
  "folie_shop_size_chart.archived": named(),
  "folie_shop_size_chart.restored": named(),
  "folie_shop_size_chart.deleted": named(),
  /** `value` : le `#RRGGBB` de la pastille. */
  "folie_shop_colour.declared": fact(payload({ subjectLabel: subjectLabel(), value: z.string() })),
  "folie_shop_colour.renamed": change(),
  "folie_shop_colour.hex_changed": change(),
  "folie_shop_colour.archived": named(),
  "folie_shop_colour.restored": named(),
  "folie_shop_colour.deleted": named(),
} as const satisfies JournalFactFamily;
