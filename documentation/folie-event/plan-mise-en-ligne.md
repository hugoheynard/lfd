# La mise en ligne de Folie Event

> 🟨 **Plan, 2026-12-24. L'étape 1 est en production depuis le 2026-12-28 : le serveur et le back-office, public fermé. Restent la porte, le site et la vente.** Il dit dans quel ordre ouvrir la
> porte, le site gratuit, puis la vente, et comment refermer chaque étape. Les adresses, réglages
> Cloudflare, secrets et poussées vers `main` sont à Hugo. Contredit par `vitruve` le 2026-12-24 ; ses
> objections (trois bloquantes) sont dans le texte.

# Partie 1 — L'explication simple

**On n'ouvre pas tout d'un coup.** Quatre étapes ; chacune sert, s'essaie et se referme seule.

```mermaid
flowchart LR
  A["1. L'équipe<br/>serveur et back-office,<br/>public fermé"] --> B["2. La porte<br/>porte.folie-events.com<br/>essai de nuit sur iPhone"]
  B --> C["3. Le site gratuit<br/>folie-events.com<br/>inscriptions"]
  C --> D["4. La vente<br/>paiement par carte"]
```

| Étape              | Ce qui s'ouvre                                        | Ce qu'il faut avant                                                                      |
| ------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1. L'équipe        | les écrans, à qui reçoit le droit ; rien au public    | rejoindre `dev`, une sauvegarde de la base                                               |
| 2. La porte        | l'application de scan, vide tant qu'on n'a pas de QR  | l'adresse `porte.folie-events.com`                                                       |
| 3. Le site gratuit | les pages des soirées, l'inscription, « mes billets » | une page d'accueil, les mentions légales, la confidentialité, une protection anti-robots |
| 4. La vente        | l'achat par carte, la revente                         | les conditions de vente, le compte Stripe de la société, l'avis de l'expert-comptable    |

**L'essai de nuit se fait à l'étape 2**, avant que le public voie quoi que ce soit : une soirée
d'essai, des billets offerts à l'équipe, un iPhone et un Android, plusieurs heures dans le noir.

**Refermer** : retirer l'adresse chez Cloudflare suffit, sans redéployer. Un téléphone de porte déjà
ouvert continue de scanner sans réseau, et garde ses passages jusqu'à la réouverture.

## Ce que Hugo doit trancher

| #   | Question                                          | Proposition                                                                                                         |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | Les adresses                                      | `folie-events.com` pour le site, `porte.folie-events.com` pour la porte, `www` renvoie au site                      |
| 2   | Le plan de table part-il avec l'étape 1 ?         | **Oui, complet** (Hugo, 2026-12-24, dit à la session du plan de table) : voir l'étape 1                             |
| 3   | Quelle société vend, et avec quel compte Stripe ? | À dire avant l'étape 4 : un seul compte est connu du code aujourd'hui, celui de La Folie Coffee                     |
| 4   | Le site ouvre-t-il en français seulement ?        | **Oui**, si les pages anglaises auront leur propre adresse (`/en/…`) : les adresses françaises ne changeront pas    |
| 5   | Anti-robots (Turnstile, de Cloudflare)            | **Oui, dès l'étape 3** : une soirée gratuite se remplit de fausses adresses, et chaque inscription envoie un e-mail |

# Partie 2 — La technique

## 1. Ce qui existe, ouvert le 2026-12-24

| Fait                                                                                                                              | Où                                              | Conséquence                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| La branche a 67 migrations que `dev` n'a pas (2026-12-27, clés des billets comprises) ; `dev` y est fusionné jusqu'à `b4f10ecaee` | `git diff`, `git merge-tree`                    | une nouvelle fusion de `dev` précède la mise en ligne                                                        |
| **Aucune route publique de Folie Event n'a d'interrupteur** : déployer l'API les rend joignables par `lafoliecoffee.info/api/lfd` | `@Controller("public…")`, `@Controller("door")` | la passerelle les ferme **avant** l'API (§ 2)                                                                |
| La passerelle ne connaît qu'un hôte, `lafoliecoffee.info`, et ses préfixes                                                        | `gateway/src/routes.ts`                         | une table par hôte                                                                                           |
| `wrangler` résout chaque liaison à la publication                                                                                 | `gateway/wrangler.toml`                         | un Worker se déploie avant la passerelle qui le nomme                                                        |
| `folie-events.com` est chez Cloudflare, MX posé, **aucune adresse web**                                                           | `dig`, ce jour                                  | deux enregistrements à créer ; ne pas toucher au MX                                                          |
| Les clés des billets se créent toutes seules (`plan-cles-des-billets.md`) ; `FOLIE_EVENT_SITE_URL` **est déjà dans GitHub**       | `gh secret list`, `gh variable list`            | elle y reste (décidé par Hugo le 2026-12-26) : d'ici l'étape 3, les liens des e-mails mènent à un site fermé |
| Un seul compte de carte, `lfc-stripe`                                                                                             | `platform/config/card-accounts.ts`              | un second est du code et une migration (§ 6)                                                                 |
| La page d'accueil et les pages légales existent, pas en ligne                                                                     | `app.routes.ts`, `page-server.ts`               | reste à publier les textes légaux                                                                            |
| La limite de débit au bord : `plan-scan.md` la dit active, `securite-frontiere-de-confiance.md` l'a mesurée inerte                | ces deux docs                                   | la mesurer à l'étape 2, et corriger celle qui a tort                                                         |

## 2. La passerelle : une table par hôte

| Hôte                                | `/api/lfd/…` admis           | Le reste                                   |
| ----------------------------------- | ---------------------------- | ------------------------------------------ |
| `porte.folie-events.com`            | `/folie-event/door/…` seul   | Worker `folie-event-door`                  |
| `folie-events.com`                  | `/folie-event/public/…` seul | Worker `folie-event-public-frontend`       |
| `www.folie-events.com`              | rien                         | redirection 302 vers le site, chemin gardé |
| `lafoliecoffee.info`, `workers.dev` | tout, **sauf ces deux-là**   | inchangé                                   |

- 🔴 **C'est le vrai interrupteur du public.** Tant que l'hôte n'est pas en ligne, la surface
  n'est joignable nulle part. Et depuis ces hôtes, on n'atteint ni le back-office ni la boutique.
- 🔴 **La règle nomme ce qui passe**, `folie-event/admin`, jamais ce qui se ferme : une adresse ajoutée
  à l'API est fermée d'office.
- 🔴 **Fermé par défaut** : le refus vaut pour tout hôte hors des deux neufs, le développement local
  excepté.
- 🔴 **Le refus compare un chemin décodé et en minuscules** : Express ignore la casse, donc
  `/Folie-Event/Public` passerait à côté d'une comparaison exacte. Sur les hôtes neufs, un chemin
  indécodable, ou portant `%2f`, `%5c` ou `\`, est refusé. **Sur la boutique, un chemin indécodable
  suit son cours d'aujourd'hui** : la lecture ne lève jamais, elle se fait sur le texte brut.
- Les noms d'hôtes restent dans `gateway/` : dans `packages/`, ils redéploieraient toutes les
  applications.
- Le refus répond 404, comme un chemin inconnu.
- Le site lit ses pages par sa liaison `PublishedEventPages`, sans passer par la passerelle : la
  fermeture ne le touche pas.
- Le trafic s'observe sous deux nœuds neufs, `folieEventSite` et `folieEventDoor`.
- **Tests** : chaque hôte contre chaque surface, casse et encodage compris ; la boutique et le
  back-office inchangés, sans toucher à leurs specs.

## 3. Corrigé avant de déployer (lot ML0, 2026-12-24)

1. **La porte se rouvre.** Cloudflare renvoie « /index.html » vers « / », et un navigateur refuse une
   page gardée qui vient d'un renvoi : le service worker garde donc « / ».
2. **Un fichier absent rend 404**, jamais la page (`not_found_handling: "none"`) : le service worker
   la garderait comme du code.
3. **L'essai de la porte tourne sous `wrangler dev`**, avec la vraie configuration
   (`trial/hosting.mjs`) : un serveur écrit à la main ne répond pas comme Cloudflare.
4. **Les cinq en-têtes qui portent un secret contiennent `token`** : c'est à ce mot que Cloudflare
   masque leur valeur dans ses journaux
   ([doc](https://developers.cloudflare.com/workers/runtime-apis/handlers/tail/)). Un test le tient.
   ⚠️ À vérifier dans les journaux à l'étape 2, avec un faux jeton.
5. **Les deux Workers journalisent** (`observability`), et un test tient la configuration de la porte :
   ni adresse publique, ni liaison.

## 4. Les étapes

### Étape 1 — L'équipe, public fermé

**Trois promotions vers `main`, dans cet ordre.** `main` ne reçoit que `origin/dev`, en avance rapide : on ne
peut pas y pousser la passerelle seule tant que `dev` porte autre chose.

1. ✅ Promouvoir ce que `dev` porte déjà (2026-12-24).
2. ✅ **La fermeture** (ML1), sur `dev` puis `main` (2026-12-24, vérifiée). Le contrôle :
   `…/api/lfd/folie-event/public/events` répond 404 **par la passerelle** (« Gateway LFC »), et que
   la boutique et le back-office répondent.
3. ✅ **Le plan de table est réuni à la branche** (2026-12-25) : sa migration `20270103160000` retire cinq
   colonnes de `seating.plan`. Sans danger tant que cette table n'a jamais été en production ; après,
   il faudrait trois déploiements.
4. Alors seulement, `feat/folie-event` rejoint `dev`, puis `main`. Avant : `dev` fusionné dans la
   branche, CI verte ; `lecteur-de-migrations` sur **toutes** les migrations de la branche réunie ; un essai sur une copie du
   schéma de production, retour compris (§ 5). Plusieurs portent une date antérieure à la dernière
   migration de `dev`, et passeront donc après elle.

**Essayé le 2026-12-26**, `dev` fusionné jusqu'à `7f4a179f44`, qui est aussi la production :

| Essai                                                   | Résultat                                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------------------- |
| Les 65 migrations, lues par `lecteur-de-migrations`     | aucune ne réécrit ni ne supprime une donnée existante ; aucun droit accordé |
| Appliquées à une copie d'une base de démonstration      | 2 secondes ; les 512 tables déjà là, ligne pour ligne, sont inchangées      |
| Le retour (runbook, « Revenir avant Folie Events »)     | l'ancien code compile et passe 453 e2e sur la base migrée                   |
| Les écrans du back-office, sur un vrai serveur          | 24 écrans ouverts sans erreur, dont 3 aussi en taille téléphone             |
| La porte et le site, par leur essai (`trial/check.mjs`) | tout passe                                                                  |

**Refait le 2026-12-28**, `dev` fusionné jusqu'à `8e58e510d8`, qui est aussi `main`, avec les clés des
billets : deux migrations de plus (67), additives, relues par `lecteur-de-migrations`. Appliquées à une
copie de la base de dev remplie, elles laissent ses 31 048 lignes en place. Sur une base neuve ainsi migrée,
l'ancien code compile et passe 997 e2e sur 1 000 ; les trois autres comptent les e-mails et les contraintes,
que le retour garde exprès. Les écrans n'ont pas été rouverts sur un vrai serveur.

**`AVANT` de la recette de retour : `8e58e510d8`**, tant que `main` n'a rien reçu d'autre. Le relire au
moment de promouvoir.

⚠️ Pas essayé : une copie de la **vraie** base (taille, transactions en cours), l'image déployée, un
vrai téléphone. Les migrations du courrier prennent un verrou court sans délai maximal : promouvoir à
une heure creuse. **Cet essai vaut pour ce point de `dev`** : s'il avance encore, refusionner, et
refaire le retour si `apps/lfd-api` a bougé.

**Les gestes de la dernière promotion**

🔴 **Folie Events part seul** : promouvoir d'abord ce que `dev` porte déjà, vérifier, puis fusionner la
branche et promouvoir de nouveau. Partis ensemble, le retour ne compile pas (essayé le 2026-12-27).

1. Sauvegarder la base, puis promouvoir : l'API avec ses migrations, le back-office ensuite.
2. Vérifier : `/health` à la bonne révision ; le serveur a créé ses deux clés de billets
   (`SELECT "purpose", "created_at" FROM "folie_event"."ticketing_key"` rend deux lignes) ; la
   fermeture tient toujours ; les écrans existants marchent. Les balayages de Folie Event et du plan
   de table tournent dès ce moment ; sans donnée, ils n'envoient rien.
3. **Hugo** : accorder les droits, rôle par rôle, **sauf `payment_accounts`**. La société, puis l'expéditeur
   `tickets@folie-events.com` dans E-mails › Folie Event.

### Étape 2 — La porte et l'essai de nuit

1. **Hugo**, chez Cloudflare : `AAAA porte → 100::`, proxifié ; « Toujours HTTPS » sur la zone (la
   caméra l'exige) ; couper ce qui modifie les pages ou bloque les appels — obscurcissement des
   e-mails, Rocket Loader, Bot Fight Mode. Notre politique de contenu refuserait leurs scripts.
2. **Hugo** : le secret `CLOUDFLARE_FOLIE_EVENT_DOOR` (« Workers Scripts · Edit »).
3. Un workflow `deploy_folie_event_door` : construire, attendre la CI, attendre l'API, `wrangler deploy`.
   Déclenché par `apps/folie-event-door/**`, `packages/**`, `pnpm-workspace.yaml` et lui-même.
4. **Une fois le Worker en ligne**, une seconde promotion : la passerelle avec la liaison, la route
   `porte.folie-events.com/*` et l'hôte.
5. Vérifier **par l'adresse publique** : la page et ses en-têtes de sécurité ;
   le service worker à la version construite ; un fichier absent en 404 ; une ouverture avec un
   faux code en 404 **de l'API** ; `/api/lfd/admin/companies` en 404 **de la passerelle**.
6. **Hugo** : poser la variable GitHub `FOLIE_EVENT_DOOR_URL` (`https://porte.folie-events.com`), puis
   relancer le déploiement du back-office, qui la lit à la construction. Le bouton « Scanner »
   paraît alors ; avant, il mènerait à une adresse fermée. Sur iPhone, il ouvre la porte dans Safari,
   pas dans l'application installée (`plan-scan.md`) : l'essayer des deux façons.
7. Mesurer la limite du bord avec 400 lectures en une minute depuis une seule adresse, et corriger
   la doc qui a tort (§ 1). Pas depuis le wifi de l'équipe : la limite compte toutes les routes, le
   back-office y serait coupé une minute. Active, elle borne à vingt-cinq téléphones derrière un même wifi.

**L'essai de nuit.** Une soirée d'essai publiée, page « ouverte » dans un mois pour rester
invisible, quota d'offerts serré, billets offerts aux adresses de l'équipe **seulement** : un
e-mail parti est parti. La séance commence après la publication et dure **plus de quatre heures** : le
scan s'arrête à sa fin. Les billets offerts entrent dans l'export fiscal de la société choisie : le
dire à la comptabilité.

| À voir sur l'iPhone, puis sur l'Android | Réussi si                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------- |
| Installation sur l'écran d'accueil      | l'accès s'ouvre dans l'application installée                              |
| Lecture dans le noir, lampe             | un billet lu en moins de deux secondes, sur un écran sombre et sur papier |
| Mode avion une heure, puis retour       | aucun passage perdu, aucun en double au back-office                       |
| Téléphone verrouillé, appel reçu        | la caméra et le bip reviennent                                            |
| Quatre heures d'affilée                 | la batterie tient ; noter le niveau au début et à la fin                  |
| Deux téléphones, même billet            | le second est rouge, ou le doublon est signalé au retour du réseau        |
| « Rendre ce téléphone »                 | plus aucun nom                                                            |

Un essai raté renvoie à la porte, pas à l'étape 3.

🔴 **Ranger la soirée d'essai : ne jamais l'« annuler ».** Une soirée annulée reste visible, ne se
modifie plus et ne s'archive pas : elle apparaîtrait sur le site le jour de son ouverture. Annuler
ses billets un par un, la **retirer** (permis quand aucune place n'est prise), puis l'archiver.

### Étape 3 — Le site gratuit

**À bâtir**, un lot à la fois (la page d'accueil et les pages légales le sont ; restent les textes à
vérifier) : Turnstile sur l'inscription et « retrouver mes billets », vérifié par l'API ;
`robots.txt` et plan du site ; l'essai sur un vrai téléphone. Le billet sans réseau
(`plan-front.md`, § 4.3) peut suivre : le QR est dans l'e-mail.

1. **Hugo** : `AAAA @ → 100::` et `AAAA www → 100::`, proxifiés ; le secret
   `CLOUDFLARE_FOLIE_EVENT_SITE`.
2. Un workflow `deploy_folie_event_site`, de même forme que la porte. Il attend l'API : sa liaison nomme un
   point d'entrée que l'ancienne n'a pas.
3. **Vérifier que l'API en ligne porte `FOLIE_EVENT_SITE_URL`** : elle est dans GitHub depuis le
   2026-12-23, et part avec la promotion de l'étape 1. Sans elle, les premiers inscrits recevraient un
   e-mail sans « mes billets », et « retrouver mes billets » n'enverrait rien.
4. Seconde promotion : la passerelle avec la liaison, les routes et les hôtes.
5. Vérifier : une soirée d'essai visible ; une adresse inventée en 404 ; aucun prix dans le HTML ;
   une inscription, son e-mail et son lien, son QR lu à la porte, le billet rendu. Puis ranger la
   soirée comme à l'étape 2.

🔴 **La vente reste fermée au serveur** : une soirée à tarif payant refuse de se publier tant que sa
société n'a pas de compte de carte rattaché (`publishability.ts`). Ce rattachement demande
`payment_accounts`, et il est **définitif** : fait trop tôt sur `lfc-stripe`, le compte de La Folie
Coffee encaisserait pour Folie Event. Personne ne reçoit donc ce droit avant l'étape 4.

### Étape 4 — La vente

Hors de ce plan, sauf ses conditions : conditions de vente acceptées avant de payer ; compte Stripe
de la société (§ 6) ; Apple Pay et Google Pay déclarés pour `folie-events.com` sur ce compte ;
paiement de test avec 3-D Secure sous la vraie politique de contenu ; avis de l'expert-comptable
(`plan-e5.md`) ; un achat réel, remboursé, facture et avoir compris. **Elle aura son propre plan,
contredit par `vitruve`** : il touche à l'argent.

## 5. Refermer, revenir en arrière

| Ce qui va mal        | Le geste                                                                                                            | Ce qui reste                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Le site ou la porte  | Cloudflare › `lfd-gateway` › retirer la route de l'hôte ; puis dans le code, sinon le prochain déploiement la remet | les données ; un téléphone ouvert scanne hors réseau, ses passages se déposent pendant sept jours                           |
| Une mauvaise version | `git revert`, puis redéployer                                                                                       | la porte garde la version choisie jusqu'à « Mettre à jour » : un correctif n'arrive **pas** sur un téléphone en service     |
| Trop d'inscriptions  | suspendre la soirée au back-office                                                                                  | les billets émis                                                                                                            |
| L'API                | revenir au commit d'avant, runbook « Revenir avant Folie Events »                                                   | les tables, additives. Après de vrais billets, **on corrige en avant** : revenir rendrait les billets invisibles à la porte |

⚠️ **Un simple `git revert` de la fusion ne se déploie pas** : il ôterait les migrations du dépôt
alors que la base les porte, et le contrôle de dérive arrêterait le déploiement. Garder seulement
`prisma/` ne suffit pas non plus : l'ancien code ne compile pas avec les nouveaux droits. La recette
qui tient est au runbook, [« Revenir avant Folie Events »](../ops/runbook.md). Elle n'est sûre
qu'avant les premiers billets.

⚠️ **Vider une variable dans GitHub ne l'ôte pas du Worker** : le déploiement saute les valeurs
vides. Pour couper les liens du site : `wrangler secret delete`, puis une image neuve.

## 6. Un second compte Stripe

Si la société qui vend n'est pas celle de `lfc-stripe` : une entrée au registre, une migration des
deux contraintes `CHECK`, trois secrets dans les trois listes que `runtime-keys` confronte, et un
webhook `/payments/webhook/<compte>` sur `lafoliecoffee.info`. **Le nom est écrit en base et ne se
renomme pas.**

## 7. Les lots

| Lot | Contenu                                                                                                                    | Dépend de         |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| ML0 | ✅ Les corrections du § 3                                                                                                  | rien              |
| ML1 | ✅ **En production** le 2026-12-24. Passerelle : la fermeture (§ 2)                                                        | rien              |
| ML2 | ✅ **En production** le 2026-12-28. Plan de table réuni, fusion de `dev`, lecture des migrations, essai du retour, étape 1 | ML0, ML1 en ligne |
| ML3 | Porte : workflow, hôte, vérifications, essai de nuit                                                                       | ML2               |
| ML4 | Site : accueil, pages légales, Turnstile, workflow, hôtes                                                                  | ML3               |
| ML5 | Vente : son propre plan                                                                                                    | ML4, questions    |

Chaque lot en ligne laisse ses gestes dans le runbook, écrits au présent. **Aucune poussée vers
`main` sans l'accord de Hugo, à chaque fois.**
