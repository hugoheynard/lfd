import { z } from "zod";

/**
 * ── Les FAMILLES D'ACTIVITÉ ─────────────────────────────────────────────────
 *
 * `GET /admin/activity-families` → `ActivityFamiliesView` ;
 * `PUT /admin/activity-families` ← `ReplaceActivityFamiliesPayload` → la liste
 * relue. Sous `b2b_growth`. Réglages ▸ Commercial ▸ Familles d'activité
 * (`documentation/commandes/les-familles-d-activite.md`).
 *
 * Une famille regroupe des débuts de code NAF (`56.1`, `56.30`) ; un code ne
 * tombe que dans une famille. Le serveur refuse (400) un recouvrement, un nom
 * dupliqué, un début mal formé ou plus de dix familles — ce schéma ne vérifie
 * que la forme.
 */
export interface ActivityFamilyView {
  readonly id: string;
  readonly label: string;
  /** Normalisés : sans point ni espace, en majuscules (`5610`, `5630`). */
  readonly prefixes: readonly string[];
}

export interface ActivityFamiliesView {
  /** Dans l'ordre de l'écran. `other` et `unknown` n'y sont jamais : ils ne se règlent pas. */
  readonly families: readonly ActivityFamilyView[];
}

export const replaceActivityFamiliesPayloadSchema = z.strictObject({
  families: z.array(
    z.strictObject({
      /** Absent : une famille neuve. */
      id: z.string().min(1).optional(),
      label: z.string(),
      prefixes: z.array(z.string()),
    }),
  ),
});
export type ReplaceActivityFamiliesPayload = z.infer<typeof replaceActivityFamiliesPayloadSchema>;
