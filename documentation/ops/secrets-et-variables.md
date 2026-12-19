# Secrets et variables — où vit chaque valeur

✅ **Inventaire relu contre GitHub et le code au 2026-08-13.**

> **2026-08-20 (soir)** — les variables Auth0 sont refondues : **un tenant, une
> variable** (`AUTH0_DOMAIN`, qui en remplaçait trois) et **une API, une
> variable** (`AUTH0_AUDIENCE_STAFF`, qui en remplaçait deux — le front la
> demandait, le backend la vérifiait, et rien ne garantissait qu'elles ne
> divergent pas). Le préfixe distingue désormais l'enseigne de la plateforme :
> `LFC_` pour ce que le client voit (la boutique), `LFD_` pour le reste.
>
> **2026-08-20** — ajout de la paire VAPID (§3 ter) ; `DATABASE_B2B_URL` devient
> `DATABASE_LFD_URL` ; **`DATABASE_PIM_URL` est SUPPRIMÉE** — le référentiel est
> passé en schéma `pim` de la base commune (B4), il n'a plus de base à lui. Les entrées sont écrites
> contre le code et le workflow ; l'inventaire complet n'a **pas** été rerelu
> contre GitHub à cette date.
>
> **2026-09-19** — sortie d'Accelerate
> ([`base-de-production.md`](base-de-production.md)) : nouveau
> secret **`DATABASE_LFD_PROD_DIRECT_URL`** (§3), et `LFD_PRODUCTION_DATABASE_URL`,
> qui n'est **pas** un secret GitHub (§3).
>
> **2026-10-19** — sortie d'Accelerate terminée : l'ancien secret
> `DATABASE_LFD_URL` (valeur Accelerate) est **supprimé** de GitHub (confirmé
> par Hugo) ; restent `DATABASE_LFD_PROD_URL` et `DATABASE_LFD_PROD_DIRECT_URL`.

## 1. La règle

```mermaid
flowchart LR
    subgraph gh["GitHub — source unique"]
        V["**Variables**<br/>valeurs PUBLIQUES<br/>(domaines Auth0, URL, ids clients SPA)"]
        S["**Secrets**<br/>valeurs sensibles<br/>(bases, clés API, tokens)"]
    end
    V --> BUILD["Build des fronts<br/>(compilé DANS le bundle)"]
    S --> SYNC["wrangler secret put<br/>à chaque déploiement"]
    V --> SYNC
    SYNC --> W["Worker"] --> F{"**RUNTIME_KEYS**<br/>filtre — container/worker.ts"}
    F -->|"nom listé"| ENV["envVars → process.env du NestJS"]
    F -->|"nom absent"| X["jeté, en silence"]
```

⚠️ **Le filtre du dernier saut est le piège nº1 de cette chaîne.** Un secret peut
être correctement posé dans GitHub, correctement poussé sur le Worker, et **ne
jamais atteindre le NestJS** — cf. §3 bis.

**Un identifiant Auth0 de SPA n'est pas un secret** : il finit dans le bundle
navigateur, c'est prévu ainsi. Le mettre en Secret ne le cacherait pas, ça
rendrait juste sa relecture pénible.

**La synchronisation ne pousse que les valeurs non vides.** C'est commode — une
fonctionnalité non configurée reste éteinte — mais c'est un piège : une variable
supprimée ou mal nommée ne provoque **aucune erreur**, le Worker garde
simplement l'ancienne valeur. Un déploiement vert ne prouve donc pas que les
secrets sont ceux qu'on croit.

## 2. Les URL, et lesquelles doivent résoudre

| Variable             | Valeur                               | Doit résoudre ?                                                                                                                                           |
| -------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LFD_API_URL`        | `https://lafoliecoffee.info/api/lfd` | **oui** — compilée DANS les 2 fronts. Schéma ET préfixe obligatoires : l'hôte nu donne une URL relative, qui tombe sur le repli SPA de Pages en 200/HTML. |
| `LFD_BACKOFFICE_URL` | `https://lfd-backoffice.com`         | oui — liens dans les e-mails staff                                                                                                                        |
| `LFC_BOUTIQUE_URL`   | `https://lafoliecoffee.info`         | **oui** — liens de création de mot de passe client                                                                                                        |
| `AUTH0_*_AUDIENCE`   | `https://api-b2b.lafoliedouce.eu…`   | **non** — ce sont des **identifiants**                                                                                                                    |

⚠️ **La distinction que porte `AUTH0_*_AUDIENCE` est celle qui se perd.** Une audience
Auth0 est une chaîne d'identification, pas une adresse à joindre. Ces domaines
ne résolvent pas, et c'est sans conséquence. Les modifier invaliderait tous les
jetons en circulation.

⚠️ **`lfc-b2b.pages.dev` n'est pas la boutique.** Elle répond encore, mais sert
une build **différente et plus ancienne**, qu'aucun workflow ne met à jour —
vérifié le 2026-12-16 en comparant les bundles servis. Elle est
absente de la liste CORS (décidé par Hugo le 2026-12-17) : le navigateur refuse
ses appels à l'API.

### Ces URL sont recopiées chez Auth0, et rien ne le rappelle 🔴

Chaque front envoie `redirect_uri = window.location.origin` — voulu : une seule
build sert tous les environnements. En contrepartie, **son origine doit être
déclarée dans l'application Auth0**, sinon le fournisseur refuse de rendre un
jeton (« Callback URL mismatch »). Trois listes, à tenir identiques :

| Application Auth0            | Doit contenir                     | Front concerné |
| ---------------------------- | --------------------------------- | -------------- |
| La Folie Coffee B2B platform | la valeur de `LFC_BOUTIQUE_URL`   | espace client  |
| LFC B2B Admin                | la valeur de `LFD_BACKOFFICE_URL` | back-office    |
| La Folie Coffee Admin Suite  | l'origine du shell                | suite interne  |

**Allowed Callback URLs**, **Allowed Logout URLs** et **Allowed Web Origins** —
les trois, pas une seule. Auth0 → Applications → _l'app_ → Settings →
Application URIs, puis « Save changes » (jusqu'à 30 s de propagation).

⚠️ **Le piège est le changement d'adresse.** Si la variable GitHub suit et
qu'Auth0 ne suit pas, la connexion casse en production sans que rien ne le
signale : ce réglage est **invisible du dépôt**, et le déploiement le plus vert
du monde ne le vérifie pas. Toute modification de `LFC_BOUTIQUE_URL` ou de
`LFD_BACKOFFICE_URL` doit donc s'accompagner de la mise à jour de ces listes,
dans le même geste.

Ajouter, ne pas remplacer : les entrées de développement (`localhost:7316`,
`127.0.0.1:7316`) doivent survivre, sinon c'est le dev qu'on casse en réparant
la production.

## 3. Les secrets, par destination

> 🔴 **le jeton d'administration de l'ancien canal, l'identifiant client de l'ancien canal et le secret client de l'ancien canal ont
> quitté cette table le 2026-09-21**, avec le canal qu'ils ouvraient.
>
> Ce qui les révoque est la **désinstallation de l'app depuis le Dev Dashboard
> l'ancien canal**, pas la suppression du code ni celle des secrets : un jeton vit chez
> le fournisseur, pas chez nous. Elle a été faite.
>
> ⚠️ **Ils n'ont jamais été des secrets GitHub** (vérifié ce jour-là) — la
> boucle de synchronisation du workflow ne pousse un nom que s'il est non vide,
> donc elle les a toujours sautés. Ils vivaient dans le `.env` du poste, et lui
> seul. C'est le genre de clé qu'on croit partout et qui n'est qu'à un endroit ;
> chercher au mauvais endroit fait conclure trop vite qu'il n'y a rien.

| Secret                                                                            | Va vers                             | Notes                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_LFD_PROD_URL`                                                           | backend B2B                         | `postgres://…@pooled.db.prisma.io` (pooler) — relayé au container sous le nom `DATABASE_LFD_URL` ; cf. ci-dessous                                                                                                                                                        |
| `DATABASE_LFD_PROD_DIRECT_URL`                                                    | `migrate deploy` (CI) **seulement** | URL **directe** `db.prisma.io` — jamais relayée au container ; **aucun repli** : absente, la migration échoue                                                                                                                                                            |
| `STRIPE_SECRET_KEY` · `STRIPE_WEBHOOK_SECRET` · `STRIPE_PUBLISHABLE_KEY`          | backend B2B                         | mode démo                                                                                                                                                                                                                                                                |
| `RESEND_MAILER_B2B_API_KEY`                                                       | backend B2B                         | envoi sortant — mise en service : [`mailer-resend.md`](mailer-resend.md)                                                                                                                                                                                                 |
| `AUTH0_M2M_CLIENT_ID` · `_SECRET`                                                 | backend B2B                         | Management API                                                                                                                                                                                                                                                           |
| `R2_KBIS_ACCESS_KEY_ID` · `R2_KBIS_SECRET_ACCESS_KEY`                             | backend B2B                         | pièces (KBIS) — bucket et endpoint sont des Variables                                                                                                                                                                                                                    |
| `R2_MEDIA_ACCESS_KEY_ID` · `R2_MEDIA_SECRET_ACCESS_KEY`                           | backend B2B                         | visuels du catalogue — **jeton restreint au seul bucket média** (cf. ci-dessous)                                                                                                                                                                                         |
| `R2_CUSTOMERS_EU_ACCESS_KEY_ID` · `R2_CUSTOMERS_EU_SECRET_ACCESS_KEY`             | backend B2B                         | bons de commande (`lfc-customers-eu`) — **posés le 2026-09-21** ; ils n'existaient pas, et rien ne le disait                                                                                                                                                             |
| `R2_PRODUCTION_ACCESS_KEY_ID` · `R2_PRODUCTION_SECRET_ACCESS_KEY`                 | backend B2B                         | papiers du fournil (`lfc-production`) — **posés le 2026-09-21** ; absents ET non audités jusque-là                                                                                                                                                                       |
| `B2B_CATALOG_PUSH_SECRET`                                                         | backend PIM **et** backend B2B      | prouve l'identité du pousseur de catalogue — **la même valeur des deux côtés**                                                                                                                                                                                           |
| `RECOMPUTE_TOKEN`                                                                 | Worker B2B **et** container         | comparé par `RecomputeGuard`                                                                                                                                                                                                                                             |
| `CLOUDFLARE_ACCOUNT_ID`                                                           | tous les déploiements               | injecté dans l'image au deploy                                                                                                                                                                                                                                           |
| `CLOUDFLARE_ANALYTICS_TOKEN`                                                      | backend B2B                         | lecture d'Analytics Engine (trafic) **et** des métriques du container (page Santé, 2026-10-19) — permission **Account Analytics: Read** ; sans elle la case API dit « jeton sans droit »                                                                                 |
| `CLOUDFLARE_API_CONTAINER_APPLICATION_ID` (Variable)                              | backend B2B                         | l'application Containers `lfd-api`, pour isoler son CPU et sa mémoire — pas un secret ; absente, « CPU non mesuré » et capacité dégradée                                                                                                                                 |
| `CLOUDFLARE_LFD_API_WORKER` · `CLOUDFLARE_LFD_GATEWAY` · `CLOUDFLARE_LFC_*_PAGES` | déploiements                        | jetons Cloudflare, un par app — préfixe `LFC_` → `LFD_` le 2026-08-20                                                                                                                                                                                                    |
| `CLOUDFLARE_LFD_ROUTE_PLANNER`                                                    | déploiement de `lfd-route-planner`  | son jeton à lui (2026-09-29) : Workers Scripts · Edit, Account Settings · Read, Cloudflare Images · Edit, **Workers R2 Storage · Edit** (bucket `lfd-map-tiles` des tuiles, lot 10 ter) — [`planificateur-de-tournees.md`](planificateur-de-tournees.md)                 |
| `ROUTE_PLANNER_TOKEN`                                                             | passerelle **et** backend B2B       | le jeton qui ouvre `/api/route-planner` — **la même valeur des deux côtés, un seul secret GitHub** ; `ROUTE_PLANNER_TOKEN_NEXT`, facultatif, le temps d'une rotation                                                                                                     |
| `VAPID_PUBLIC_KEY` · `VAPID_PRIVATE_KEY`                                          | backend B2B                         | signent les notifications poussées — cf. §3 ter ; `VAPID_SUBJECT` est une Variable                                                                                                                                                                                       |
| `FIELD_ENCRYPTION_KEY`                                                            | backend B2B                         | scelle les IBAN des clients au repos — **le backend refuse de démarrer sans elle** ; signe aussi, par une clé DÉRIVÉE (HKDF), les liens d'annulation des invités — voir sous le tableau                                                                                  |
| `FOLIE_EVENT_ACCESS_KEY` · `FOLIE_EVENT_TICKET_KEYS`                              | backend (Folie Event)               | la clé du HMAC des liens « mes billets », et les clés Ed25519 du QR des billets (JSON) — facultatives : absentes, l'inscription répond 503 ; mal formées, l'API refuse de démarrer. Rotation : [`runbook.md`](runbook.md), « Les clés de la billetterie de Folie Event » |
| `FOLIE_EVENT_SITE_URL`                                                            | backend (Folie Event)               | le site public de Folie Event, racine du lien « mes billets » des e-mails (`…/billets#<jeton>`) — une variable, pas un secret ; facultative : absente, les e-mails partent avec le QR de chaque billet, sans le lien                                                     |

**🔴 Tourner `FIELD_ENCRYPTION_KEY` tue aussi tous les liens d'annulation déjà
envoyés** (décidé le 2026-10-13,
[`annulation-par-le-client.md`](../commandes/annulation/annulation-par-le-client.md),
C6.4). Le lien « gérer ou annuler ma commande » du courriel d'un invité
porte `HMAC-SHA256(orderId)` sous une clé **dérivée** de celle-ci
(`AppConfig.cancellationLinkKey`, HKDF-SHA256, étiquette
`lfd/order-cancellation-link/v1`) — aucune variable de plus, et la clé du
coffre ne signe jamais telle quelle. Une rotation (qui exige déjà de
re-sceller les IBAN) rend tous ces liens « introuvables » : les invités passent
alors par la boutique, rien d'autre ne casse. Changer l'étiquette a le même
effet. Ne la tourner que sur fuite.

Elle dérive aussi, sous l'étiquette `lfd/mail-recipient-search/v1`
(`AppConfig.mailRecipientSearchKey`, 2026-11-08), la clé des **empreintes
d'adresses** que le suivi des e-mails range quand le staff cherche les envois
d'une adresse ([`le-suivi-des-e-mails.md`](../mail/le-suivi-des-e-mails.md),
décision 8). Une rotation rend les empreintes déjà rangées incomparables aux
nouvelles ; aucun accès n'en dépend.

**🔴 Elle dérive enfin les deux clés de la désinscription des e-mails**
(2026-11-08, [`la-desinscription-et-l-accord.md`](../mail/la-desinscription-et-l-accord.md),
U2) : `lfd/mail-unsubscribe/v1` (`AppConfig.mailUnsubscribeTokenKey`) chiffre
le jeton des liens « Se désinscrire », qui n'expirent pas ; et
`lfd/mail-unsubscribe-print/v1` (`AppConfig.mailMarketingPrintKey`) calcule
l'empreinte des adresses du registre de préférence marketing. Une rotation —
ou un changement d'étiquette — **tue tous les liens de désinscription déjà
partis** (la page répond, rien n'est désinscrit), et rend les empreintes
rangées incomparables : une adresse **effacée** et désinscrite, qui n'a plus
que son empreinte, cesserait d'être protégée. Décision irréversible pour les
e-mails déjà envoyés ; avant toute rotation, recalculer les empreintes des
lignes qui ont encore leur clé, et accepter la perte des lignes effacées.

**Elle scelle aussi le secret de signature des abonnés de la vitrine**
(2026-10-18, [`vitrine.md`](../webhooks/vitrine.md)) :
une rotation le rend illisible, et chaque abonné doit être régénéré à l'écran
— le geste est au [runbook](runbook.md) (« Le webhook de la vitrine »).

**La base a deux URL, et c'est voulu** (sortie d'Accelerate, 2026-09-19). Le
container joint le **pooler mutualisé** ; une migration tient des verrous et
enchaîne des instructions sur une même session, et ne passe donc **pas** par un
pooler : `deploy_lfd_api.yml` (« Migrer la base ») la lance par
`DATABASE_LFD_PROD_DIRECT_URL`. Les deux visent la même base
([`base-de-production.md`](base-de-production.md)).

- **Une URL Accelerate est refusée au démarrage** (2026-09-22) : l'API ne
  démarre que sur un `postgres(ql)://`. Il n'y a plus de retour arrière vers
  Accelerate, et `/health` ne publie plus de transport.
- **`LFD_PRODUCTION_DATABASE_URL` n'est ni un secret GitHub ni une ligne du
  `.env`.** ⚠️ Plus aucun outil ne la lit depuis le 2026-10-15 : son seul
  lecteur, l’import de la mercuriale, est supprimé avec le prix décidé
  (lot D de `catalogue/plan-catalogue-synchronise-par-audience.md`). Ce qui suit
  décrit l'état d'avant. Seul import-mercuriale (retiré au lot D) la lisait — l'unique outil de
  `prisma/` destiné à la production, qui ne lit jamais `DATABASE_LFD_URL`. Elle
  se pose dans l'environnement du terminal pour l'occasion, depuis le
  gestionnaire de mots de passe, jamais sur la ligne de commande. Les autres
  outils de `prisma/` refusent toute cible dont l'**hôte** n'est pas local.

**Le PIM ne reçoit aucun webhook** — zéro occurrence de « webhook » dans son
code source. Le seul endpoint entrant de tiers est `POST /payments/webhook`
côté B2B, et sa cible déclarée chez Stripe (`api-b2b.lafoliedouce.eu`) ne
résout pas : il est déjà mort.

## 3 bis. Le dernier saut — `RUNTIME_KEYS` 🔴

Poser un secret sur le Worker **ne suffit pas**. Le Worker ne transmet au
container que les noms inscrits dans `RUNTIME_KEYS`
(`apps/lfd-api/container/worker.ts`) ; tout le reste est jeté
sans un mot.

Cette liste avait dérivé de ce que lit `AppConfig` — cinq noms `STORAGE_*`
hérités d'un ancien nommage, là où le code lit `R2_*`. Conséquence en production,
constatée le **2026-08-14** : le container démarrait sans stockage **ni mailer**.
Tout dépôt de KBIS rendait 500, et **aucune invitation n'est jamais partie** — le
staff copiait les liens à la main sans savoir qu'il contournait une panne.

`container/__tests__/runtime-keys.spec.ts` compare désormais la liste aux noms
réellement lus, **dans les deux sens** : un nom manquant casse la CI, un nom mort
aussi. Un nom mort est aussi dangereux qu'un nom absent — il fait croire qu'un
réglage est branché.

⚠️ **Une variable qui change ne redémarre pas le container.** Les `envVars` ne
sont lues qu'à son démarrage, et un changement de secret ne déclenche **aucun**
rollout — seule une image neuve le fait. Cf.
[`../ci-cd/todo-deploiement-en-exploitation.md`](../ci-cd/todo-deploiement-en-exploitation.md).

## 3 ter. La paire VAPID — ce qu'elle est, et ce qu'elle n'est pas

Elle **n'ouvre rien** : ce n'est ni une clé d'API, ni un jeton d'accès. C'est une
paire de signature qui répond à une seule question, posée par le service de push
(Apple, Google, Mozilla) à chaque envoi : _« qui es-tu, et est-ce bien toi qui as
signé ce message ? »_

- **`VAPID_PUBLIC_KEY`** est publique par construction : le navigateur la reçoit
  au moment de s'abonner et la transmet à son service de push, qui s'en servira
  pour vérifier nos signatures. Elle se pose quand même **côté backend** et non
  dans le front : c'est l'API qui la sert (`GET /admin/notifications/push/key`),
  de sorte qu'elle ne puisse jamais diverger de la privée.
- **`VAPID_PRIVATE_KEY`** signe. Elle ne quitte pas le serveur.
- **`VAPID_SUBJECT`** est notre **adresse de contact**, pas un secret — d'où la
  Variable plutôt que le Secret. Détail plus bas.

### `VAPID_SUBJECT` : à qui écrire quand nos envois posent problème

La norme (RFC 8292) exige que chaque envoi porte un moyen de joindre celui qui
l'émet — un `mailto:` ou une URL `https:`. Ce n'est pas de la formalité : le
service de push est un intermédiaire qui transporte des millions de messages, et
quand une source se met à mal se comporter (volume anormal, abonnements morts en
masse), il a besoin d'un humain à prévenir avant de couper. Une source
injoignable, il la coupe sans prévenir.

Ce n'est **pas** l'expéditeur affiché : la personne qui reçoit la notification ne
voit jamais cette valeur. Elle ne sert qu'entre notre serveur et le service de
push.

Le défaut est `mailto:` + `MAILER_FROM_ADDRESS` — notre adresse d'expédition, qui
est déjà la nôtre et déjà surveillée. La poser explicitement n'a d'intérêt que
pour router ces signalements ailleurs que dans la boîte transactionnelle.

### La régénérer : ce qui se passe vraiment

Un abonnement de navigateur est **scellé** à la clé publique qui l'a créé.
Changer la paire ne casse pas seulement la signature : elle rend tous les
abonnements existants définitivement inutilisables. Aucun réglage serveur ne les
répare — seul un navigateur peut en fabriquer un neuf.

Deux mécanismes encaissent le coup, et il faut les connaître tous les deux :

1. **Le front se réabonne tout seul.** Au démarrage de l'app, si un abonnement
   existe et que sa clé ne correspond plus à celle du serveur, il est remplacé
   **en silence** — la permission du navigateur, elle, reste acquise. Il suffit
   donc que chacun ouvre le back-office une fois. Personne ne clique sur rien.
2. **Les orphelins partent au bout d'une semaine.** Un abonnement refusé (403)
   n'est pas oublié tout de suite : il l'est après un délai de grâce. Ce délai
   existe parce qu'une paire **mal déployée** refuse exactement comme un
   abonnement périmé — oublier au premier refus viderait la table sur une erreur
   de configuration.

Ce qui reste vrai malgré ces deux filets : **quelqu'un qui n'ouvre pas l'app ne
reçoit plus rien**, et rien ne le lui dit. Le journal, lui, le dit — un
`push_all_rejected` en `error` signale une paire qui ne correspond à rien.

Génère la paire une fois, et garde-la.

## 4. La liste qui fait foi

Pas ce document : la **boucle `for name in …`** en fin de chaque workflow de
déploiement. C'est elle qui décide ce qui est réellement poussé au Worker. Ce
tableau est une aide à la lecture, pas une source de vérité — s'ils divergent,
c'est le workflow qui a raison.

### Le bucket média : deux Variables, et pourquoi elles n'en sont pas

`R2_MEDIA_BUCKET` et `R2_MEDIA_PUBLIC_BASE_URL`
(`https://media.lafoliecoffee.info`) sont des **Variables**, pas des secrets :
la seconde finit dans le HTML de chaque fiche produit, elle ne protège rien.

Elles vont pourtant **ensemble avec le jeton**, et le code refuse le dépôt si
l'une manque. Un bucket accessible sans domaine qui le sert produirait le pire
des trois états : les octets partent, la base enregistre une adresse que
personne ne résout, et rien ne le dit avant l'affichage — longtemps après.

⚠️ **`R2_ENDPOINT` n'est pas un fait du compte.** Il dépend de la
**juridiction** du bucket, choisie à sa création et jamais modifiable ensuite.
Deux buckets sont en juridiction EU — `lfc-b2b-kbis` et `lfc-customers-eu`
(`…{compte}.eu.r2.cloudflarestorage.com`) —, deux n'en ont aucune —
`lfc-media` et `lfc-production` (`…{compte}.r2.cloudflarestorage.com`). D'où un
`R2_*_ENDPOINT` par usage, avec repli sur `R2_ENDPOINT` quand tous partagent une
juridiction. Une seule valeur pour tous rend une erreur S3 opaque au premier
dépôt.

🔴 **`R2_CUSTOMERS_EU_ENDPOINT` est donc OBLIGATOIRE**, et sa valeur est celle de
`R2_KBIS_ENDPOINT` — même compte, même juridiction. 🔴 **`R2_PRODUCTION_ENDPOINT`
l'est aussi**, avec la valeur de `R2_MEDIA_ENDPOINT` (sans juridiction) : le
repli sur `R2_ENDPOINT`, qui est européen, fait refuser chaque dépôt du bucket
`lfc-production` (« AccessDenied », constaté le 2026-11-24 au premier tirage du
dossier provisoire). Posée ce jour-là. Une variable posée ne prend effet qu'avec
une image neuve : un déploiement sur un commit neuf.

🔴 **Les deux buckets EU sont ceux qui portent de la donnée de personnes** : les
pièces d'identité d'une entreprise, et les bons de commande — nom, adresse, et ce
que quelqu'un a acheté. C'est le critère, pas l'ancienneté du bucket.

Le jeton doit être **restreint au bucket média**. C'est tout l'intérêt d'avoir
séparé les usages : les visuels sont publics par construction, les KBIS sont des
pièces d'identité d'entreprise, et un jeton fuité depuis le premier ne doit pas
ouvrir les seconds.

## 5. Ce que je ne fais jamais

Les valeurs se copient **du tableau de bord d'origine vers GitHub, directement**.
Jamais par un terminal, jamais dans une conversation, jamais dans un fichier du
dépôt. Une valeur qui transite par un historique de commandes est une valeur à
faire tourner.
