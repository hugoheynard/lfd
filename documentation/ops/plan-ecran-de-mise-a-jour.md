# Plan — « Mise à jour en cours » n'est pas « en panne » (2026-12-07, v2)

📐 Plan, doc-first. Demandé par Hugo le 2026-12-07, après la mise en production
de `fade0fc83` : le back-office est resté sur une page blanche pendant la
bascule de l'API. La v1 (décider sur la révision servie) a été contredite par
`vitruve` et abandonnée : § 3.

## Partie 1 — l'explication simple

L'API tourne dans **un seul** conteneur. À chaque déploiement, Cloudflare
arrête l'ancien avant que le nouveau soit prêt : pendant ce trou, plus rien ne
répond. Le trou dure d'habitude une trentaine de secondes ; le 2026-12-07, il a
duré 3 à 4 minutes (journal de l'étape « Attendre que l'image neuve serve » :
11 réponses de l'ancienne révision, 8 essais sans réponse, puis la nouvelle).

**Pourquoi une page blanche.** Au chargement, le back-office lit les droits de
la personne (`/admin/me`) ; les pages attendent cette lecture derrière leur
garde de permission, et rien n'est dessiné pendant ce temps. Dans le trou, la
bibliothèque des conteneurs attend l'instance jusqu'à ~28 s avant de rendre un
`503` en texte brut. Chaque rafraîchissement relançait l'attente : blanc, encore.

Ce plan fait trois choses :

1. **Plus jamais de blanc** : pendant la lecture des droits, un indicateur de
   chargement ; au-delà de 35 s sans réponse, l'écran de panne.
2. **L'API dit « mise à jour »** pendant les 10 minutes qui suivent un
   déploiement, si son conteneur ne tourne pas : réponse immédiate `503`
   `service.updating`, au lieu de faire attendre.
3. **Le back-office montre deux écrans différents** :
   - « Le service est en cours de mise à jour — merci de patienter » : neutre,
     sans bouton, il réessaie seul et reprend dès que l'API répond ;
   - « Le back-office ne répond pas » (existant) : ton alerte, bouton
     Réessayer. C'est lui qui paraît hors de la fenêtre de mise à jour, et
     **toujours** au bout de 10 minutes, même si la mise à jour ne finit pas.

```mermaid
sequenceDiagram
  participant BO as Back-office
  participant W as Worker lfd-api
  participant C as Conteneur
  BO->>W: GET /admin/me (par la passerelle)
  alt conteneur en marche
    W->>C: la requête
    C-->>BO: 200
  else déployé il y a moins de 10 min, conteneur arrêté
    W-->>BO: 503 service.updating, Retry-After 10
    Note over BO: écran « mise à jour », réessai seul
  else sinon
    W->>C: la requête, comme aujourd'hui
    C-->>BO: réponse, ou 503 de la bibliothèque
    Note over BO: au besoin, écran de panne
  end
```

## Partie 2 — la technique

### 2.1 Le Worker connaît l'instant de son déploiement

- `wrangler.jsonc` gagne `"vars": { "DEPLOYED_AT": "__DEPLOYED_AT__" }` ; le
  workflow `deploy_lfd_api.yml` le remplace par l'instant ISO du job, dans le
  même pas que le `sed` de `__IMAGE_TAG__` (l. 441).
- Un `wrangler rollback` remet les `vars` d'avant, donc un `DEPLOYED_AT`
  ancien : la fenêtre est close, une panne reste une panne.

### 2.2 La décision, pure et testée

Une fonction pure à ajouter à côté de `edge-guard.ts` (dans `apps/lfd-api/container/`), testée comme lui :

```
availabilityOf({ now, deployedAt, running, internal })
  internal (crons, hôte https://internal/)             → pass
  running                                              → pass
  deployedAt illisible                                 → pass
  now − deployedAt < 10 min et non running             → updating
  sinon                                                → pass
```

- `running` est `this.ctx.container.running` — l'état **vivant**, pas le
  statut gardé en stockage par la bibliothèque, qui peut rester `healthy`
  après l'arrêt de l'ancien conteneur (`container.js` 0.3.7, l. 868 : la
  bibliothèque elle-même teste `running` d'abord).
- `updating` : `Backend.fetch` répond aussitôt `503`, `Retry-After: 10`,
  `content-type: application/json`, corps
  `{ "code": "service.updating", "message": "Le service est en cours de mise à jour, merci de patienter." }`.
  Cette réponse ne démarre rien : ce sont `/health` (que le workflow
  interroge toutes les 10 s après « Deploy Worker ») et le cron de maintien au
  chaud (`*/5`, interne) qui démarrent le conteneur, par le chemin `pass`. Une
  requête de l'écran ne relance donc pas un démarrage concurrent.
- **`/health` reste `pass`** : c'est lui que le workflow interroge pour savoir
  que l'image neuve sert, et c'est lui qui la fait démarrer.
- **Les crons sont exemptés** (`internal`) : la facture de 23h55 et les passes
  nocturnes attendent le démarrage comme aujourd'hui, elles ne sont jamais
  refusées.

### 2.3 La passerelle

Elle relaie la réponse amont telle quelle (`gateway/src/index.ts`, l. 128-137)
et n'a pas de délai propre : rien à changer.

### 2.4 Le back-office

- **Un intercepteur HTTP** lit toute réponse `503` dont le corps porte
  `code: "service.updating"` et lève un signal global `serviceUpdating`
  (`ServiceUpdates`, un store à signal). La coquille (`app.html`) affiche alors
  l'écran de mise à jour à la place du contenu routé, et réessaie `/health`
  toutes les 10 s ; à la première réponse `200`, le signal retombe et les
  droits se relisent.
- `PermissionsStore.load` : un **délai de 35 s** (au-delà des ~28 s de la
  bibliothèque) ; passé, l'état devient `unavailable`. Pendant la lecture,
  la coquille montre un `fold-loading` au lieu de rien.
- Un geste (écriture) parti pendant la mise à jour reçoit ce même `503` : son
  erreur dit le message du serveur (« … merci de patienter ») et l'écran de
  mise à jour paraît. Le geste n'est pas rejoué automatiquement.

### 2.5 Ce que le plan ne fait pas

- Il ne supprime pas le trou : il le rend lisible. Faire se chevaucher deux
  conteneurs reste une décision distincte.
- La boutique n'est pas couverte : même code `service.updating`, second temps.
- Hors fenêtre (un démarrage à froid après 1 h d'inactivité, une panne), rien
  ne change côté API : la requête attend, puis la bibliothèque rend son `503`.

### 2.6 Tests

- `availabilityOf` : chaque branche, fenêtre aux bornes (9 min 59 / 10 min),
  `deployedAt` illisible, `internal`.
- Le store `ServiceUpdates` et l'intercepteur : un `503` `service.updating`
  lève le signal ; un `503` texte ne le lève pas ; un `200` de `/health` le
  baisse.
- `PermissionsStore` : délai dépassé → `unavailable`.
- La coquille : chargement, mise à jour, panne — trois écrans distincts.

## 3. La v1 et pourquoi elle est abandonnée (`vitruve`, 2026-12-07)

La v1 décidait sur « la dernière révision qui a répondu », gardée par l'objet :

- l'objet ne peut pas lire la révision d'une réponse (elle n'est que dans le
  corps de `/health`) ; et pendant la bascule l'ANCIEN conteneur répond sous le
  NOUVEAU code (`code_update_strategy: immediate`) — la v1 aurait noté la
  révision neuve comme servie, et raté le trou ;
- le statut `healthy` est gardé en stockage et peut survivre à l'arrêt du
  conteneur ;
- rien ne bornait la mise à jour dans le temps : une image qui ne démarre
  jamais aurait dit « patientez » sans fin, et un `wrangler rollback` aussi ;
- les crons de 23h55 et de nuit auraient été refusés au lieu d'attendre.

La v2 répond à chacun : l'instant du déploiement au lieu de la révision,
`running` au lieu du statut gardé, une fenêtre de 10 minutes, les crons
exemptés.

## 4. Où on en est (2026-12-07)

- **✅ En production le 2026-12-07 — plus de page blanche.** `PermissionsStore` lit `/admin/me` avec un
  délai (`PERMISSIONS_READ_TIMEOUT_MS`, 35 s) : passé, l'écran de panne
  existant paraît. Pendant la lecture, la coquille montre « Chargement de vos
  accès… » (`fold-loading-state`) au lieu d'un contenu vide.
- **Pas bâti — « mise à jour » distincte de « panne ».** La v2 (§ 2.2) a été
  contredite à son tour : pendant le trou, la bibliothèque des conteneurs
  démarre l'instance à chaque requête, et `ctx.container.running` vaut alors
  vrai — la branche `updating` ne paraîtrait presque jamais (`container.js`
  0.3.7, `doStartContainer`). Distinguer les deux demande un signal que seul
  le déploiement possède (une marque posée par le workflow autour de « Deploy
  Worker » et bornée dans le temps). Décision à prendre avec Hugo ; les §§ 2.1
  à 2.6 ne sont pas à bâtir en l'état.
