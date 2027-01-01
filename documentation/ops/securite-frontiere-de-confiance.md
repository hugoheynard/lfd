# La frontière de confiance — ce que le mur tient, et ce qu'il ne tient pas

✅ **État au 2026-08-13.** Chaque affirmation ci-dessous a été mesurée en
production. Celles qui ne l'ont pas été sont dites telles quelles.

## 1. Les trois couches, et laquelle protège vraiment

```mermaid
flowchart TB
    C["Client"] --> G["**Passerelle**<br/>seule adresse publique"]
    G --> W["**Worker backend**<br/>rate-limit d'edge Cloudflare"]
    W --> N["**NestJS**<br/>throttler applicatif"]

    style W stroke-dasharray: 5 5
```

| Couche                       | État                                                        |
| ---------------------------- | ----------------------------------------------------------- |
| Passerelle                   | ✅ seule porte ; les backends n'ont plus d'adresse publique |
| Rate-limit d'edge Cloudflare | ❌ **inerte** — ne se déclenche jamais                      |
| Throttler NestJS             | ✅ **la seule limite réelle**, et elle est incontournable   |

**Le rate-limiter d'edge ne fonctionne pas.** Le binding est déclaré au premier
niveau (`ratelimits`, pas `unsafe.bindings`), visible dans la version déployée
(`env.RATE_LIMITER (300 requests/60s)`) — et pourtant `limit()` rend toujours
`success: true`. Prouvé deux fois, dont une à un seuil de **5 requêtes / 10 s**
avec 30 requêtes séquentielles : **zéro 429**.

⚠️ **Ne pas re-diagnostiquer côté configuration.** Elle est exonérée. C'est un
comportement de plateforme, à porter chez Cloudflare si le besoin revient. Le
code est laissé en place parce qu'il est correct et coûte zéro.

## 2. L'IP cliente : le trou qui a été bouché

Le throttler NestJS clé sur `x-lfc-client-ip`. Jusqu'au 2026-08-13, **le client
écrivait cet en-tête lui-même** : personne ne l'écrasait, malgré un commentaire
affirmant le contraire (« recopié et écrasé par la gateway, non spoofable ») —
alors qu'aucune passerelle n'était sur le chemin.

Mesure sur `/platform-settings` (limite 60/min), 75 requêtes :

|                      | Avant                | Après                |
| -------------------- | -------------------- | -------------------- |
| En-tête **fixe**     | 60 passent, 15 × 429 | idem                 |
| En-tête **tournant** | **0 × 429**          | 61 passent, 14 × 429 |

Il suffisait d'incrémenter un en-tête à chaque requête pour n'être jamais
limité. **La seule protection qui marchait était grande ouverte.**

Le correctif est dans le Worker, pas dans le backend : c'est lui la frontière de
confiance — dernier point qui connaît la vraie IP (`cf-connecting-ip`, posée par
Cloudflare et infalsifiable) et premier que la requête franchit. Il réécrit
l'en-tête systématiquement, et le **supprime** quand il n'y a pas d'IP, plutôt
que de laisser filer une valeur cliente.

C'est verrouillé par 12 tests par backend (`container/__tests__/edge-guard.spec.ts`),
eux-mêmes vérifiés par mutation : transmettre la requête originale fait tomber
2 tests, relire l'en-tête client en fait tomber 7.

**La règle qui en sort** : un commentaire qui écrit « non spoofable » doit
nommer **qui** écrase la valeur et **sur quel chemin**. Sans sujet, c'est un
vœu, et personne ne le revérifie.

## 3. CORS

Liste **fermée**, définie dans `packages/endpoints` (`PROD_CORS_ORIGINS`).
Vérifiée en production, préflight par préflight — **rejouée le 2026-12-16** :

| Origine                    | Verdict                                         |
| -------------------------- | ----------------------------------------------- |
| `lafoliecoffee.info`       | autorisée — la boutique, servie par la zone     |
| `lfc-ecommerce.pages.dev`  | autorisée — le projet Pages de la boutique      |
| `lfd-backoffice.com`       | autorisée — **le back-office**                  |
| `lfd-backoffice.pages.dev` | autorisée — le projet Pages du back-office      |
| `lfc-b2b-admin.pages.dev`  | autorisée — **retirée du code, à rejouer**      |
| `lfc-b2b.pages.dev`        | refusée — une build que rien ne met plus à jour |
| `lfc-b2b-eu7.pages.dev`    | refusée — ancienne boutique, morte au DNS       |
| `evil.example`             | refusée                                         |

🔴 **Le tableau nomme les origines réellement servies.** Une liste blanche qui
en oublie une se lit encore comme juste, parce que tout marche — et le jour où
on la resserre, on retire la mauvaise ligne.

⚠️ `lfc-b2b.pages.dev` est retirée de la liste (décidé par Hugo le 2026-12-17). La
production la refuse à partir du déploiement de l'API qui porte ce retrait :
rejouer son préflight juste après.

⚠️ `lfc-b2b-admin.pages.dev` (l'ancien back-office) et `lfc-pim.pages.dev`
(l'ancien front du référentiel, absent de ce tableau alors qu'il était dans la
liste) sont retirées de la liste (décidé par Hugo le 2027-01-01). Aucune des
deux ne résolvait plus, et un nom de projet Pages libéré se reprend par
n'importe quel compte Cloudflare : l'origine laissée là aurait été celle d'un
inconnu, admise par l'API. La production les refuse à partir du déploiement de
l'API qui porte ce retrait : rejouer leurs deux préflights juste après, et
passer la ligne du tableau à « refusée ».

🔴 **Le CORS n'est que la moitié du geste.** Auth0 n'est pas dans ce dépôt : si
l'une de ces deux adresses figure encore dans les URL de rappel ou les origines
web autorisées d'une application Auth0, elle s'y retire à la main — c'est là,
et non au CORS, qu'une origine reprise obtiendrait un jeton.

La dernière ligne compte autant que les autres : élargir une liste blanche sans
vérifier qu'elle refuse toujours le reste, c'est se contenter d'un test qui ne
peut pas échouer.

**Le CORS n'a pas eu à déménager** quand la passerelle s'est intercalée :
l'`Origin` reste celle du front, le backend décide, la passerelle relaie.

## 4. Ce que le mur ne tient pas

- **Les fronts n'ont pas de politique de contenu complète.** La boutique et le
  back-office refusent d'être encadrés et posent `nosniff`, `Referrer-Policy`
  et `Permissions-Policy` (§ 6), mais rien ne restreint les scripts ni les
  appels sortants : une injection de script lirait les jetons, qui vivent en
  `localStorage`.
- **Pas de WAF, pas de règles de rate limiting Cloudflare** : produits de zone,
  et le compte n'a aucune zone.
- **La passerelle est un point unique de défaillance.** Elle est triviale et
  sans état, et désormais couverte par la CI (typecheck, lint, 8 tests) — mais
  un point unique reste un point unique.
- **Aucun secret partagé entre passerelle et backends.** Le lien de confiance
  repose entièrement sur le fait que les backends n'ont pas d'adresse publique.
  Le jour où l'un d'eux en retrouve une, l'invariant tombe **en silence** — c'est
  exactement le mode de panne dont on sort.
- **Le parcours utilisateur complet, connexion Auth0 comprise, n'a jamais été
  vérifié de bout en bout.** Les contrôles ci-dessus prouvent le transport, le
  CORS et les limites — pas qu'un humain passe.

## 5. Folie Event, fermé au public (en production depuis le 2026-12-24)

La passerelle ne laisse passer de `/api/lfd/folie-event/…` que `admin`, l'équipe
derrière ses droits (`gateway/src/closed-surfaces.ts`). Tout le reste répond 404, sur
toutes les adresses : inscriptions, billets et porte n'ont pas de compte à demander, et
l'API les servirait à tous dès son déploiement. La règle nomme ce qui passe, donc une
adresse ajoutée à l'API est fermée d'office. En développement local, par sous-domaine,
elles répondent.

**Vérifier** : la première rend `404` avec « Gateway LFC » ; la seconde, `401` une fois
l'équipe de Folie Event en ligne, un `404` de l'API avant.

```bash
curl -si https://lafoliecoffee.info/api/lfd/folie-event/public/events
```

```bash
curl -si https://lafoliecoffee.info/api/lfd/folie-event/admin/events
```

## 6. Les en-têtes des fronts

La boutique et le back-office sont des fichiers statiques servis par Cloudflare
Pages ; leurs en-têtes s'écrivent dans `public/_headers` de chaque application,
et la passerelle relaie la réponse de Pages telle quelle.

| En-tête                                                            | Ce qu'il empêche                                             |
| ------------------------------------------------------------------ | ------------------------------------------------------------ |
| `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'` | l'encadrement par un site tiers ; le déplacement de la base  |
| `X-Frame-Options: DENY`                                            | le même encadrement, pour les navigateurs anciens            |
| `X-Content-Type-Options: nosniff`                                  | un type deviné sur le contenu                                |
| `Referrer-Policy: strict-origin-when-cross-origin`                 | un chemin porteur d'identifiant envoyé à un autre site       |
| `Permissions-Policy`                                               | caméra, micro, position hors de ce que l'application utilise |

L'aperçu de la boutique (`preview/public/_headers`) a sa propre politique : il
est le seul à accepter un cadre, et seulement depuis le back-office.

⚠️ **Écrits, pas encore vérifiés en production** (2027-01-01). Après le
déploiement des deux fronts : `curl -sI` sur chacune des deux adresses, et
ouvrir un panneau qui affiche un PDF dans le back-office.

Ce qui reste à bâtir est la politique complète (`script-src`, `connect-src`,
`img-src`, `frame-src`). Elle demande la liste des origines réellement chargées
en production — API, Auth0, paiement, Sentry, médias, tuiles de carte — et
s'essaie d'abord en `Content-Security-Policy-Report-Only` : une politique
écrite de mémoire couperait la boutique.

## 7. Le jeton machine

Les tâches planifiées n'ont pas d'utilisateur connecté : elles présentent un
secret partagé, `RECOMPUTE_TOKEN`, dans l'en-tête `x-lfc-recompute-token`, que
`RecomputeGuard` compare à temps constant. Un seul secret garde toutes les
routes machine, des purges aux balayages de prélèvement, de facturation et de
remboursement.

```mermaid
flowchart LR
    cron["Cron du Worker"] -->|"direct, avec le jeton"| api["Conteneur de l'API"]
    ci["CI et runbook"] -->|"/admin/ops/* avec le jeton"| worker["Worker d'entrée"]
    tiers["Tout autre appel du dehors"] -->|"jeton retiré"| worker
    worker --> api
```

- **Le cron parle au conteneur sans passer par le Worker d'entrée**
  (`postSweep`, `container/worker.ts`). C'est le seul appelant des balayages.
- **Du dehors, le jeton n'atteint que `/admin/ops/*`** — les contrôles que la CI
  et le runbook lancent après un déploiement (`logs`, `capabilities`,
  `identity-check`, `mail-check`, `shelf-cache`). Partout ailleurs, le Worker
  d'entrée retire l'en-tête (`withScopedMachineToken`, `container/edge-guard.ts`),
  et la garde refuse. Un jeton volé ne déclenche donc ni prélèvement ni
  remboursement depuis Internet.
- **Sa longueur se contrôle au déploiement**, avant tout build : moins de 32
  caractères arrête `deploy_lfd_api.yml`. L'API, elle, ne refuse pas de démarrer
  sur un jeton court — un oubli ne fait jamais tomber la production.

Ce que ça ne tient pas : le secret reste unique. Qui le détient lit encore les
journaux d'erreurs et interroge l'existence d'une adresse par `/admin/ops/*`.
Une route d'exploitation neuve se range sous `/admin/ops/` ; un balayage neuf,
jamais.

⚠️ **Écrit, pas encore vérifié en production** (2027-01-01). Après le
déploiement de l'API : un `curl` avec le jeton sur `/admin/ops/capabilities`
doit répondre, le même sur `/admin/outbox/purge` doit rendre 401.
