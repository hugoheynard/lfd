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

| Origine                    | Verdict                                          |
| -------------------------- | ------------------------------------------------ |
| `lafoliecoffee.info`       | autorisée — la boutique, servie par la zone      |
| `lfc-ecommerce.pages.dev`  | autorisée — le projet Pages de la boutique       |
| `lfd-backoffice.com`       | autorisée — **le back-office**                   |
| `lfd-backoffice.pages.dev` | autorisée — le projet Pages du back-office       |
| `lfc-b2b-admin.pages.dev`  | autorisée — **héritée, morte au DNS, à retirer** |
| `lfc-b2b.pages.dev`        | refusée — une build que rien ne met plus à jour  |
| `lfc-b2b-eu7.pages.dev`    | refusée — ancienne boutique, morte au DNS        |
| `evil.example`             | refusée                                          |

🔴 **Le tableau nomme les origines réellement servies.** Une liste blanche qui
en oublie une se lit encore comme juste, parce que tout marche — et le jour où
on la resserre, on retire la mauvaise ligne.

⚠️ `lfc-b2b.pages.dev` est retirée de la liste (décidé par Hugo le 2026-12-17). La
production la refuse à partir du déploiement de l'API qui porte ce retrait :
rejouer son préflight juste après.

⚠️ `lfc-b2b-admin.pages.dev`, l'ancienne adresse du back-office, reste
**autorisée** alors qu'elle ne résout plus : la retirer est un geste sur une
frontière de sécurité, à décider pour lui-même.

La dernière ligne compte autant que les autres : élargir une liste blanche sans
vérifier qu'elle refuse toujours le reste, c'est se contenter d'un test qui ne
peut pas échouer.

**Le CORS n'a pas eu à déménager** quand la passerelle s'est intercalée :
l'`Origin` reste celle du front, le backend décide, la passerelle relaie.

## 4. Ce que le mur ne tient pas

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
