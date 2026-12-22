import { Prisma } from "../../../platform/database/client/client.js";

/**
 * Les fragments SQL partagés par les deux adaptateurs des particuliers du
 * comptoir. Ils restent dans `infrastructure/` : aucun type Prisma n'en sort.
 */

/**
 * Un **particulier** : une personne de `users` rattachée à aucune société (ni
 * membre, ni invitée à l'être) et non désactivée. Les comptes connectables et
 * les fiches invitées (`auth0_sub` nul) en sont tous deux.
 */
export const PARTICULAR_WHERE = Prisma.sql`
  u.status <> 'disabled'
  AND NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.user_id = u.id)
`;

/**
 * La clé de rapprochement d'un téléphone, calculée en base — la même règle que
 * `phoneMatchKey` (domaine), qui la décrit : `+` de tête et chiffres seuls,
 * `00` vaut `+`, un `(0)` disparaît d'un numéro international, `+33` se ramène
 * au `0` national, tout autre indicatif garde sa forme internationale sans `+`.
 * Les deux changent ensemble ; le moindre écart se voit dans
 * `test/counter-particulars.e2e-spec.ts`.
 *
 * Les motifs n'ont pas de barre oblique inverse : `Prisma.sql` les mangerait.
 */
export const PHONE_KEY = Prisma.sql`
  CASE
    WHEN u.phone ~ '^[[:space:]]*[+]'
      OR regexp_replace(u.phone, '[^0-9]', '', 'g') LIKE '00%'
      THEN (
        SELECT CASE
          WHEN international LIKE '33%' THEN '0' || substr(international, 3)
          ELSE international
        END
        FROM (
          SELECT CASE
            WHEN u.phone ~ '^[[:space:]]*[+]' THEN cleaned
            ELSE substr(cleaned, 3)
          END AS international
          FROM (
            SELECT regexp_replace(
              regexp_replace(u.phone, '[(][[:space:]]*0[[:space:]]*[)]', '', 'g'),
              '[^0-9]', '', 'g'
            ) AS cleaned
          ) AS phone_cleaned
        ) AS phone_international
      )
    ELSE regexp_replace(u.phone, '[^0-9]', '', 'g')
  END
`;
