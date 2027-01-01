# Runbook — les gestes, et comment savoir qu'ils ont marché

✅ **Vérifié le 2026-08-13.** Chaque geste est suivi de son **contrôle**. Un
déploiement vert ne prouve rien tout seul — cette page existe pour ça.

⚠️ **Deux gestes de la section « Déployer » étaient faux, et l'ont été pendant
deux déploiements** : la commande de fusion et l'adresse du back-office. Tous
deux corrigés et **rejoués** le 2026-09-13, à l'occasion de la promotion
`544c54e6`. Le reste de la page n'a pas été revérifié à cette date — une page
qu'on lit sous pression mérite qu'on sache jusqu'où elle a été éprouvée.

## Déployer

Tout part d'une **avance rapide** de `main` sur `dev`. Les filtres de chemins
choisissent quoi redéployer.

```bash
git push origin dev                # la CI tourne sur dev, et seulement là
# … attendre qu'elle soit verte …
git push origin dev:main           # avance rapide : main reçoit CE commit-là
```

🔴 **Depuis le 2026-09-25, plus de commit de fusion, et plus de CI sur
`main`.** Les promotions se faisaient par `git merge --no-ff dev` : le commit de
fusion avait un SHA qu'aucune CI n'avait vu, et la CI se rejouait donc sur
`main`, sur un arbre identique à `dev` déjà vert. Mesuré le 2026-09-24 : 14
minutes d'attente sur 21 avant le premier déploiement. Désormais `main` reçoit
le SHA de `dev`, et les déploiements retrouvent son run de CI par ce SHA
(`.github/actions/attendre-un-run`).

**Ce qui empêche de revenir en arrière** :

- le hook `.githooks/pre-push` refuse une promotion qui ne pousse pas
  exactement `origin/dev`, ou dont la CI est rouge ;
- côté serveur, un commit qui atteindrait `main` sans être passé par `dev` n'a
  aucun run de CI : l'attente des déploiements échoue, et rien ne part.

**Un correctif qui ne peut pas attendre la CI** : `pnpm tool hotfix`, décrit dans
[`hotfix.md`](hotfix.md). Il ne touche pas `main`, et bloque la promotion tant
que le sujet n'est pas repris dans `dev`.

Si `main` porte un jour un commit que `dev` n'a pas, l'avance rapide devient
impossible : **réaligner `dev` d'abord**, par `git merge --ff-only origin/main`
sur `dev`, puis `git push origin dev`.

⚠️ La CI de `dev` annule un run en cours quand un nouveau commit arrive
(`cancel-in-progress`). On promeut donc le dernier `dev` publié, celui dont la
CI a fini — le hook y veille.

**Contrôle** — pour un backend, lire l'étape « Migrer la base » :

```bash
gh run view <run-id> --log | grep -i "Migrer la base" | grep -iE "Applying|No pending|Datasource"
```

`Applying migration …` ⇒ le schéma a bougé. `No pending migrations` ⇒ rien à
faire, ce qui est normal — **sauf** juste après un changement de base, où ce
message signifie qu'on tape encore sur l'ancienne.

La migration passe par le secret **`DATABASE_LFD_PROD_DIRECT_URL`** (URL
directe), pas par celui du container ; absent, elle échoue en le nommant — cf.
[`base-de-production.md`](base-de-production.md).

## Après un déploiement vert : les opérations après déploiement

Une reprise de données qu'un déploiement laisse à faire ne se lance plus du
poste, avec l'URL de production dans l'environnement : elle se **simule** puis
s'**applique** depuis le back-office
([`les-operations-apres-deploiement.md`](les-operations-apres-deploiement.md)).

**Le premier jour — avant le déploiement qui en a besoin** (§ 7.9) : accorder
`ops_post_deploy` à l'écran (`/admin/staff-roles`) à qui fera le geste.
Aucune migration ne l'accorde (`lint:no-role-grants-in-migrations`) ; sans lui,
la liste et les gestes rendent `403`. Lecture = voir et simuler ; écriture =
appliquer.

**Après chaque déploiement vert :**

1. **Sauvegarder la base** : une reprise n'a pas de retour arrière automatique.
2. Ouvrir « Après déploiement » et lire la liste — `GET /admin/ops/post-deploy`.
   `anyToDo: false` ⇒ rien à faire, on s'arrête là.
3. Pour chaque opération **à faire**, **dans l'ordre de la liste** (§ 7.1 ;
   une opération qui en attend une autre le dit, « ne s'applique qu'après … ») :
   « Simuler » (`POST …/:key/simulate`), lire le compte, l'échantillon et la
   limite, cocher « j'ai lu », « Appliquer » (`POST …/:key/apply`).
4. Relire l'état jusqu'à `succeeded` (`GET …/runs/:runId`) ; l'avancement est
   réécrit après chaque lot.
5. Relire la liste : l'opération appliquée doit être « rien à faire ». Les cas
   « à trancher à la main » restent listés, sans la tenir ouverte.

**Les refus, et le geste de sortie** — tous en `409` :

- « Simulez d'abord » : pas de simulation à son nom, simulation déjà
  appliquée, faite par une autre image, ou de plus de 15 minutes ⇒ simuler de
  nouveau ;
- « déjà en cours » : une application de la même opération tourne ⇒ attendre
  son issue ;
- « ne s'applique qu'après … » : l'opération précédente est encore à faire.

**Si l'application échoue ou est interrompue** (`failed`, ou `interrupted`
quand le processus s'est arrêté avant la fin — tout redémarrage, même sur
la même image, balaie les lignes `running`) : ce qui a été écrit lot par lot reste écrit, chaque ligne est
rejouable. Lire `failure`, simuler de nouveau sur la révision courante, puis
appliquer.

⚠️ **État au 2026-11-01** : les routes sont livrées ; l'écran « Après
déploiement » et le bandeau du back-office viennent au lot front suivant.
D'ici là, les routes s'appellent directement, ou les scripts `backfill:*` servent de secours (`--production <nom de la base>` retapé).

**État au 2026-11-01, soir** : la liste est **vide**. Les deux premières
opérations (politiques des mercuriales, remises des commandes) ont été
simulées à zéro en production et retirées (plan, § 8). L'écran affiche
« Aucune opération après déploiement » ; le geste ci-dessus vaut pour la
prochaine reprise qu'un déploiement apportera. Le script
`backfill:mercuriale-promotion-policies` n'existe plus ;
`backfill:order-discounts` reste (`documentation/promotions/promotions.md`, § 2.12).

## Après avoir changé une variable GitHub

Rien ne se déclenche : les variables ne sont lues qu'au build.

```bash
gh workflow run deploy_lfd_api.yml --ref main
```

Refusé tant qu'un hotfix n'est pas repris : `main` l'effacerait. Viser alors son
tag, `--ref hotfix-prod/<sujet>` ([`hotfix.md`](hotfix.md)).

**Contrôle** — pour un front, lire la valeur **dans le bundle servi**, pas dans
la configuration :

```bash
curl -s https://lfd-backoffice.com/ | grep -oE 'main-[A-Z0-9]+\.js' | head -1
curl -s https://lafoliecoffee.info/ | grep -oE 'main-[A-Z0-9]+\.js' | head -1
```

puis chercher l'URL attendue dans ce fichier. C'est le seul contrôle qui
distingue « déployé » de « configuré ».

🔴 **Une sortie vide ne dit pas « front mort »** : `curl` rend la même chose
pour une adresse qui n'existe plus. Vérifier d'abord le code HTTP :

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://lafoliecoffee.info/
```

`200` : l'adresse sert. `000` : elle ne résout pas, c'est l'adresse qu'il faut
corriger ici. Les adresses de ce paragraphe ont été essayées le 2026-12-16. Le
projet Pages `lfd-backoffice.pages.dev` sert le même back-office ;
`lfc-b2b-eu7.pages.dev`, l'ancienne boutique, n'existe plus.

⚠️ **Chercher la chaîne attendue dans le BON fichier.** Les deux fronts
découpent en chunks paresseux : `main-*.js` ne porte que ce qui est chargé au
démarrage — les routes, et rien des écrans. Un libellé d'écran (« Passer une
commande ») est absent de `main` **même dans un build correct**. Pour prouver
qu'une version est servie, viser ce qui vit dans `main` — un chemin de route,
une URL d'API — ou télécharger le chunk concerné. Le 2026-09-13, le contrôle
fait sur `main` a conclu à tort que le déploiement n'était pas passé.

## Vérifier que le mur tient

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://lfd-api.lafoliedouce.workers.dev/health
curl -s -o /dev/null -w "%{http_code}\n" https://lfd-gateway.lafoliedouce.workers.dev/api/lfd/health
curl -s -o /dev/null -w "%{http_code}\n" https://lfd-gateway.lafoliedouce.workers.dev/api/lfd/admin/pricing
```

Attendu : **404**, **200**, **401**. Un `200` sur la première ligne veut dire que
la porte directe est rouverte.

⚠️ Ce contrôle visait `/platform-settings` jusqu'au 2026-09-03. **Cette route
n'existe plus**, et un 404 des DEUX côtés ressemblait à un mur qui tient alors
qu'il ne mesurait qu'une adresse morte. D'où les trois lignes : `/health` est
publique et prouve que la gateway sert ; une route `admin` doit rendre **401**
sans jeton, ce qui prouve en plus que l'application est bien derrière — un mur
qu'on ne teste que sur du 404 ne distingue pas « fermé » de « rien ».

⚠️ Tant que l'ancien Worker `lfc-b2b-backend` n'est pas supprimé, teste-le AUSSI :
il porte encore les mêmes secrets et la même image, et sa porte directe est
fermée par le même `workers_dev: false` — mais un Worker qu'on croit mort et qui
répond est exactement le genre de chose qu'on ne découvre pas.

⚠️ Laisser **une minute** après un déploiement avant de conclure : la
propagation des routes Cloudflare prend plusieurs dizaines de secondes. Mesurer
trop tôt fait conclure à un échec qui n'existe pas.

## Vérifier le CORS

```bash
curl -s -D- -o /dev/null -X OPTIONS \
  https://lfd-gateway.lafoliedouce.workers.dev/api/lfd/feature-access \
  -H "Origin: https://lafoliecoffee.info" \
  -H "Access-Control-Request-Method: GET" | grep -i access-control
```

Et **toujours** avec une origine qui doit être refusée (`https://evil.example`) :
sans ça, on teste une porte ouverte, pas une serrure.

## Vérifier que le throttler limite le bon client

```bash
U=https://lfd-gateway.lafoliedouce.workers.dev/api/lfd/feature-access
for i in $(seq 1 75); do curl -s -o /dev/null -w "%{http_code}\n" -H "x-lfc-client-ip: 198.51.100.$i" $U; done | sort | uniq -c
```

Attendu : ~60 × `200` puis des `429`. **Zéro 429** signifierait que l'en-tête
forgé recrée un quota à chaque requête — la faille de l'IP cliente rouverte.

## Rouvrir une porte en urgence

Dans `apps/lfc-*/wrangler.jsonc` : `"workers_dev": false` → `true`, commit,
push. C'est un interrupteur de secours, pas un mode de fonctionnement — la
passerelle reste le chemin normal.

## Fermer ou ouvrir la boutique en ligne — ce geste n'existe plus

> ⚠️ **Retiré le 2026-10-09** (Hugo). La clé « Boutique » (`shop`) a quitté
> l'accès aux fonctionnalités, avec « Mes commandes », « Mes factures », « Menu
> au bureau » et « Livraison aux particuliers » : la boutique est **toujours
> ouverte à la commande**, et ces écrans toujours montrés. Il n'y a plus de
> réglage pour fermer la vente en ligne ; la fermer demanderait un déploiement.
>
> La livraison aux particuliers ne se règle plus que dans **« Livraison »**
> (`/b2b/reglages`, case B2C — `openToB2c`), que le serveur oppose au devis et
> à la passation, avec ou sans compte.

`/admin/feature-access` ne porte plus que le **mandat SEPA client**
(`customerMandate`, fermé par défaut, sans exemption possible).

**Comment savoir ce qui est servi** — sans jeton :

```bash
curl -s https://lfd-gateway.lafoliedouce.workers.dev/api/lfd/feature-access
```

(La passerelle est la seule porte publique et retire le préfixe `/api/lfd` —
`documentation/ci-cd/architecture-deploiement.md`.)

Attendu : `{"customerMandate":"closed"}` (ou `"open"` si l'admin l'a ouvert).

**Les lignes d'avant ne sont pas effacées.** Une dérogation ou une exemption
posée sur une clé retirée reste en base ; l'écran la liste en tête, sous
« Des lignes en base ne correspondent pas au catalogue », et rien ne
l'applique. Ce n'est pas une panne à corriger.

## Revenir en arrière

Cloudflare garde les versions. Le plus sûr reste de **redéployer le commit
précédent** : l'image est taguée par SHA, donc reproductible.

```bash
git revert <sha> && git push
```

Pour une **migration de base**, il n'y a pas de retour arrière automatique. Un
déplacement de données se fait en trois déploiements — étendre, basculer,
resserrer — précisément pour que chaque étape soit réversible seule.

## La base de production — pas de retour à Accelerate

La production joint le pooler mutualisé (`postgres://…@pooled.db.prisma.io`)
par l'adaptateur `pg` depuis le 2026-09-19, et l'API **refuse de démarrer** sur
une URL `prisma+postgres://` depuis le 2026-09-22. Il n'existe donc **aucun
retour arrière vers Accelerate** : ni secret qui en garde la valeur (supprimé
de GitHub), ni code qui saurait la servir. Une panne de base se traite sur le
pooler ou l'URL directe, jamais en revenant en arrière. Transport, secrets et
pool : [`base-de-production.md`](base-de-production.md).

## Mettre en service le planificateur de tournées (`lfd-route-planner`)

Préalable, depuis le renommage du 2026-09-29 (ex-`lfd-osrm`, jamais déployé) :
créer le secret GitHub `ROUTE_PLANNER_TOKEN`
(`openssl rand -base64 48 | tr -d '\n' | gh secret set ROUTE_PLANNER_TOKEN`),
puis supprimer l'ancien (`gh secret delete OSRM_TOKEN`) — un secret GitHub ne
se renomme pas et ne se relit pas.

Trois déploiements séparés, dans cet ordre, chacun vérifié avant le suivant :
**(1)** `lfd-route-planner` par son workflow ; **(2)** la passerelle, qui gagne
`/api/route-planner` et pose le jeton `ROUTE_PLANNER_TOKEN` — elle échoue à la publication si
`lfd-route-planner` n'existe pas ; contrôle `curl` : 401 sans jeton, 200 avec ;
**(3)** la variable `ROUTE_PLANNER_URL=https://lafoliecoffee.info/api/route-planner`, puis un
redéploiement de l'API, qui lit le même secret `ROUTE_PLANNER_TOKEN`. Contrôles,
retour arrière et rotation du jeton :
[`planificateur-de-tournees.md`](planificateur-de-tournees.md#mettre-en-service--lordre-une-étape-à-la-fois).

⚠️ Retirer `ROUTE_PLANNER_URL` (ou `ROUTE_PLANNER_TOKEN_NEXT`) des réglages GitHub ne le retire
pas du Worker : les workflows ne font que poser. Le geste complet
(`wrangler secret delete`) est dans la même page.

## Savoir ce que l'instance en ligne sait faire

Un réglage absent n'est pas une erreur : c'est une **capacité éteinte**, et
l'app le sait. Pour le lui demander :

```bash
curl -s https://<api>/admin/ops/capabilities -H "x-lfc-recompute-token: <jeton>"
```

Elle rend la révision servie et la liste des canaux éteints — la capacité en
mots métier, la variable à poser, ce qui ne marchera pas. Rien de secret n'en
sort : l'inventaire ne manipule que des booléens.

**Sans jeton ni journal**, le même inventaire se lit dans le back-office :
OPS → Santé, carte **« Capacités »** (droit `ops_health`, route
`GET /admin/ops/capabilities/staff`). Elle passe en tête de page dès qu'une
capacité est bloquante, et suit les briques sinon ; « Tout est branché » quand
la liste est vide. Chaque ligne dit la capacité, sa gravité, ce qu'elle
empêche et le NOM de la variable — jamais sa valeur. Le geste de sortie est
celui écrit sur la carte : poser la variable dans les secrets du workflow
`deploy_lfd_api.yml`, puis redéployer — un secret posé ne relance rien. Les
deux routes lisent le même bulletin de démarrage ; celle au jeton reste celle
du cron et de l'exploitation.

La sonde publique `/health` en porte les **compteurs** (`capabilities.blocking`
/ `.degraded`), sans nommer aucun réglage : dire au monde quelle porte n'est pas
verrouillée est une aide qu'on ne doit qu'à soi-même. Le déploiement s'arrête
sur un canal bloquant (étape « Inventaire des canaux »).

## Avant de déployer « un seul défaut de livraison »

⚠️ **À faire une seule fois, AVANT le merge dans `main`** qui emporte
`20260903190000_un_seul_defaut_de_livraison`.

Cette migration pose un index **unique partiel** sur `addresses`. Sa pose échoue
— sans rien écrire — si une société porte déjà **deux** adresses de livraison par
défaut. Un échec de migration arrête le déploiement en cours de route ; le
constater après coup coûte un aller-retour et une fenêtre d'indisponibilité.

Le contrôle est une **lecture**. Il se passe par `psql`, avec la chaîne relue
dans `Connection strings` de la console Prisma (la console n'a pas d'éditeur
SQL — cf. « Remettre la production à blanc ») :

```sql
SELECT company_id, count(*) AS defauts
  FROM public.addresses
 WHERE kind = 'delivery' AND archived_at IS NULL AND is_default
 GROUP BY company_id
HAVING count(*) > 1;
```

**Zéro ligne ⇒ déployer.** C'était le cas sur dev le 2026-09-03.

**Une ligne ou plus ⇒ ne pas déployer tel quel.** La réparation se fait par une
migration qui précède celle-ci, jamais par un `UPDATE` d'astreinte : une
correction manuelle en production diverge en silence de toute base reconstruite.
La règle de départage est celle du domaine — `DeliveryAddressBook.settleDefault`
garde le défaut en place s'il est valide, sinon promeut **la plus ancienne** :

```sql
UPDATE public.addresses a
   SET is_default = false
 WHERE a.kind = 'delivery' AND a.archived_at IS NULL AND a.is_default
   AND a.id <> (
     SELECT b.id FROM public.addresses b
      WHERE b.company_id = a.company_id AND b.kind = 'delivery'
        AND b.archived_at IS NULL AND b.is_default
      ORDER BY b.created_at ASC LIMIT 1);
```

Ce que ça change pour le client concerné : le formulaire de commande
présélectionne une autre de **ses** adresses. Rien n'est supprimé, rien ne part
ailleurs — une commande **fige** ses lignes postales à la passation. La société
était déjà dans un état indéfini, où l'application choisissait arbitrairement.

**Ce que l'index ne dit pas** : « au moins un défaut ». Un index unique ne compte
pas jusqu'à un. Cette moitié-là n'est tenue que par l'agrégat, qui redresse un
carnet bancal à la lecture — donc seulement pour les sociétés dont quelqu'un
touche les adresses.

🔴 **Si le commit visé ne connaît pas un droit déjà accordé, retirer ce droit
d'abord.** Un rôle qui porte une ressource inconnue de l'API devient illisible en
entier : ses porteurs perdent **tous** leurs droits, administrateur compris. Dans
`/admin/staff-roles`, l'enlever de chaque rôle, puis de chaque dérogation, et
seulement ensuite redéployer.

## Après avoir déployé les droits de Folie Event

La migration `20261225090000_les_droits_de_folie_event` ajoute
`folie_event_programme` et `folie_event_settings` **sans les accorder**. Ils
n'ouvrent encore aucun écran : **ne rien accorder** avant la mise en service du
premier lot ([`plan-e1.md`](../folie-event/plan-e1.md), § 7). Tant qu'aucun rôle ne
les porte, revenir en arrière est sans risque ; ensuite, voir « Revenir en
arrière ».

La migration `20261228090000_le_droit_des_inscrits_de_folie_event` ajoute de même
`folie_event_guests`, la liste des inscrits et leurs e-mails, **sans l'accorder**.
Ne rien accorder avant la mise en service des inscriptions
([`plan-e2.md`](../folie-event/plan-e2.md), § 10).

La migration `20261229090000_le_droit_de_la_porte_de_folie_event` ajoute de même
`folie_event_door`, l'accès des téléphones de porte, **sans l'accorder**. Ne rien
accorder avant la mise en service de la porte
([`plan-e3.md`](../folie-event/plan-e3.md), § 11).

La migration `20261230090000_le_droit_des_comptes_d_encaissement` ajoute de même
`payment_accounts`, le rattachement d'un compte de carte à une société, **sans
l'accorder**. Ne l'accorder qu'aux personnes qui décident qui encaisse
([`plan-e4.md`](../folie-event/plan-e4.md), § 6).

La migration `20270101090000_les_droits_des_remboursements_de_folie_event` ajoute de
même `folie_event_refunds` (rembourser, valider les demandes) et `folie_event_fiscal`
(l'export fiscal, qui contient des noms), **sans les accorder**. Ne rien accorder avant
la mise en service des remboursements ([`plan-e5.md`](../folie-event/plan-e5.md), § 9).

Cinq autres droits arrivent de même, **sans être accordés** : `seating_plans` (salles et plans
de table), `seating_allergies` (les allergies des convives), `folie_event_messages` (écrire aux
inscrits), `folie_event_legal` (les textes légaux) et `folie_event_keys` (changer ou retirer les
clés des billets : en retirer une annule les QR ou les liens de toutes les sociétés). **N'accorder `seating_allergies` à
personne** avant l'avis d'un juriste.

## Revenir avant Folie Events

**En clair.** On remet l'ancien code de l'API et on garde tout le reste : la base, les paquets
partagés, les e-mails, le back-office. La boutique, le comptoir et la comptabilité retrouvent
leur code d'avant ; les écrans de Folie Events répondent « introuvable ».

🔴 **Jamais `git revert` de la fusion** : il ôterait les migrations du dépôt alors que la base
les porte, et le contrôle de dérive arrêterait le déploiement.

**1. Savoir si le retour est permis.** Lecture seule :

```sql
SELECT count(*) FROM "folie_event"."ticket";
SELECT "state", count(*) FROM "payment"."card_payment"
 WHERE "subject_type" = 'folie_event_order' GROUP BY "state";
```

Zéro partout, ou seulement des billets d'essai de l'équipe : on peut revenir. **De vrais billets,
ou un paiement `folie_event_order`, même en cours : corriger en avant.** L'ancien code ne saurait
pas enregistrer l'achat, et la carte serait débitée sans billet.

**2. Fermer ce qui est ouvert.** Suspendre chaque soirée au back-office. Si la porte ou le site
sont en ligne, retirer leur route : Cloudflare › `lfd-gateway`. **Ne pas attendre les e-mails** :
l'ancien code garde le bloc des e-mails et envoie ce qui reste.

**3. Préparer le retour**, dans un dossier propre : l'outil refuse le moindre fichier non commité.
`AVANT` est le commit de `main` juste avant la promotion, noté ce jour-là.

🔴 **Cette recette suppose que Folie Events est parti SEUL.** Si d'autres nouveautés de `dev` sont
parties dans la même promotion, l'ancien code ne compile pas avec les paquets partagés d'aujourd'hui
(essayé le 2026-12-27). D'où l'ordre : promouvoir d'abord ce que `dev` porte déjà, vérifier, et
seulement ensuite fusionner Folie Events et le promouvoir.

```bash
pnpm tool hotfix start retour-folie-events
```

```bash
AVANT=<sha noté le jour de la promotion>
```

```bash
git restore --source="$AVANT" --staged --worktree -- apps/lfd-api/src
```

```bash
git restore --source=HEAD --staged --worktree -- apps/lfd-api/src/mail apps/lfd-api/src/platform/config apps/lfd-api/src/lafoliecoffee/growth/domain/activity-module.ts
```

**4. Contrôler que l'API compile.** Sans mémoire agrandie, `tsc` plante et fait croire à une erreur.

```bash
pnpm install && pnpm --filter lfd-api exec prisma generate
```

```bash
pnpm exec turbo run build --filter='./packages/**'
```

```bash
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter lfd-api exec tsc --noEmit
```

**5. Committer, puis déployer l'API seule**, sans attendre la CI :

```bash
git commit -m "fix(api): revenir avant Folie Events"
```

```bash
pnpm tool hotfix deploy api
```

**Pourquoi ces chemins restent.** Le client Prisma, bâti sur la base d'aujourd'hui, connaît les
nouveaux droits et la marque `folie_event` ; l'ancien code seul ne compile pas avec lui. Les
paquets partagés, le bloc `mail`, sa configuration et la carte des modules du journal ne font
qu'ajouter. Les garder évite aussi deux pannes : un rôle qui porte un droit inconnu se lirait
« aucun droit », et une seule demande `folie_event` arrêterait la relance des e-mails de
**toutes** les marques. Aucun droit n'est donc à retirer.

**Ce qu'on verra, et qui n'est pas une panne**

- Cinq balayages du Worker écrivent un 404 à chaque passage.
- La carte « comptes de carte » d'une entité juridique ne répond plus.
- 🔴 L'effacement des allergies s'arrête. Si des allergies ont été saisies, ne pas laisser durer.

⚠️ La recette rend le `src` d'`AVANT` **entier** : tout ce qui est parti en production depuis,
promotion ou hotfix, disparaît avec. Dans ce cas, corriger en avant.

### Repartir en avant

`main` contient toujours Folie Events, et la promotion de `dev` est bloquée par le hotfix.

1. Corriger dans `dev`, avec un test sous `apps/lfd-api/` et la ligne
   `Hotfix-Repris: retour-folie-events` dans le message.
2. Promouvoir, puis lire la révision sur `/health`. 🔴 Une promotion qui ne touche ni
   `apps/lfd-api/` ni `packages/` ne redéploie pas l'API : la production resterait sur l'ancien
   code sans rien dire. Dans ce cas : `gh workflow run deploy_lfd_api.yml --ref main`.
3. Pour changer une simple variable pendant le retour, déployer le retour lui-même :
   `gh workflow run deploy_lfd_api.yml --ref hotfix-prod/retour-folie-events`.

## Les e-mails de Folie Event encore à partir

La migration `20261231160000_l_espace_d_e_mails_de_folie_event` élargit quatre contraintes du
schéma `mail` à l'espace `folie_event`. Elle est additive et ne se défait pas.

Pour savoir ce qui reste à partir, échecs relancés compris (dix essais, 23 heures) :

```sql
SELECT "status", count(*) FROM "mail"."mail_request"
 WHERE "brand" = 'folie_event'
   AND ("status" IN ('requested', 'sending')
        OR ("status" = 'failed' AND "attempts" < 10
            AND "first_attempt_at" >= now() - interval '23 hours'))
 GROUP BY "status";
```

Ne rien écrire à la main dans `mail_request`.

L'expéditeur `tickets@folie-events.com` se règle **à l'écran** (E-mails › Folie Event ›
Identité d'envoi), jamais par une migration ; le domaine `folie-events.com` est vérifié chez
Resend (suivi des clics coupé, `plan-e2.md`, § 3).

## Après avoir déployé « Nous écrire » : accorder `b2b_contact`

La migration `20261009140000_nous_ecrire` ajoute la ressource `b2b_contact`
(objets de contact, carte de contact, messages reçus) **sans l'accorder à
personne** — une migration n'écrit jamais un droit
(`lint:no-role-grants-in-migrations`). Tant que rien n'est fait, les pages
« E-commerce LFC › Contact » répondent 403 à tout le monde, administrateur
compris, et la cloche « Nous écrire » ne sonne chez personne.

**Le geste, juste après le déploiement** : `/admin/staff-roles`, rôle
« Administrateur », ressource « Nous écrire » → écriture ; puis tout autre rôle
qui doit lire ou traiter les messages. Plan :
[`demandes-clients.md`](../demandes-client/demandes-clients.md), §5.6.

## Avant de déployer « un seul détenteur par société »

⚠️ **À faire une seule fois, AVANT le merge dans `main`** qui emporte
`20260903200000_un_seul_detenteur_par_societe`. Même forme que le contrôle
ci-dessus : un index unique partiel, dont la pose échoue — sans rien écrire — si
une société porte déjà deux détenteurs.

```sql
SELECT company_id, count(*) AS detenteurs
  FROM public.memberships WHERE role = 'owner'
 GROUP BY company_id HAVING count(*) > 1;
```

**Zéro ligne ⇒ déployer.** C'était le cas sur dev le 2026-09-03.

**Une ligne ou plus ⇒ ne pas déployer tel quel**, et ne pas trancher en SQL : le
choix « lequel des deux reste détenteur » est **commercial**, pas technique — le
détenteur est celui dont l'adresse a ouvert le compte, et se tromper donne les
clés de l'espace à la mauvaise personne. Remonter la liste, faire trancher, puis
rétrograder les perdants (`role = 'admin'`, qui garde l'accès sans la détention)
dans une migration qui précède celle-ci.

## Recenser les fiches dont l'adresse du détenteur diverge de son compte

La fiche d'une société porte l'adresse de son contact détenteur
(`companies.contact_email`) ; le compte détenteur porte la sienne
(`users.email` du membre `owner`). Quand les deux diffèrent, la personne de la
fiche se connecte et n'arrive pas dans l'espace pro. Lecture seule :

```sql
SELECT c.reference, c.raison_sociale, c.contact_email AS fiche, u.email AS compte, u.status
  FROM public.companies c
  JOIN public.memberships m ON m.company_id = c.id AND m.role = 'owner'
  JOIN public.users u ON u.id = m.user_id
 WHERE lower(trim(c.contact_email)) <> lower(trim(u.email))
 ORDER BY c.raison_sociale;
```

**Chaque ligne se règle à l'écran, une par une** : fiche client → onglet
Informations → carte « Détenteur du compte » → « Changer l'adresse du
détenteur », avec l'adresse que le client utilise réellement (demander, ne pas
supposer : la fiche peut être la fausse). Jamais un `UPDATE` de masse : le
transfert rattache le compte, prévient les bonnes personnes et écrit le journal.

## Avant de déployer « le staff n'entre plus par son adresse »

Lot 0 de [`plan-connexion-sociale.md`](../auth-inscription/plan-connexion-sociale.md)
(2026-09-17). L'accès au back-office refuse désormais un `sub` hors connexion
base de données (Google, Facebook, sans-mot-de-passe…), et ne relie une fiche
par son adresse que si elle est **vérifiée** et **jamais liée**.

**Avant le merge, lire en production** :

```sql
select count(*) from staff_users
where auth0_id is not null and auth0_id not like 'auth0|%';
```

Chaque ligne comptée est un membre qui prendra un `403` au déploiement. Le
geste de sortie est dans le back-office : **renvoyer son invitation**. Elle
rouvre une identité par l'adresse de la fiche, relie la fiche au nouveau `sub`
et envoie un lien de mot de passe — le même geste répare un `sub` mort
(identité supprimée puis recréée chez Auth0).

**L'admin racine** (`BOOTSTRAP_ADMIN_EMAIL`) naît sans lien : c'est le seul
qui entre encore par son adresse. Si elle n'est pas vérifiée chez Auth0 (un
compte créé à la main l'est rarement), il prend un `403` et personne ne peut
l'inviter. Sortie : Auth0 → User Management → l'utilisateur → marquer l'adresse
vérifiée (ou lui envoyer la vérification), puis **se reconnecter** — le claim
n'est relu qu'à la connexion suivante.

**Le tenant** : l'Action `add-email-claim` doit poser `…/email_verified` sur
le jeton de l'audience admin, et Google doit rester coupé sur l'application
admin (fait le 2026-09-17).

**En local** : le bypass (`dev-staff`) et un vrai login Auth0 ne se volent
plus la fiche de l'admin racine. Celle qui l'a liée en premier la garde ;
pour changer, remettre `auth0_id` à `NULL` sur la base **locale**.

## Après avoir déployé « l'invitation expirée refusée à l'entrée »

Migration `20261010140000_l_invitation_du_rattachement` (2026-10-10,
[`architecture-compte-client-cycle-de-vie.md`](../auth-inscription/architecture-compte-client-cycle-de-vie.md)
§8.1 bis). L'entrée — client et staff — refuse désormais une invitation de
plus de 7 jours. La migration donne une **grâce** : toute invitation en cours
repart de l'instant du déploiement.

**Juste après le déploiement, lire en production** — les deux doivent rendre `0` :

```sql
-- une personne invitée dont un rattachement n'a pas reçu la grâce
select count(*) from memberships m join users u on u.id = m.user_id
where u.status = 'invited' and m.invited_at < now() - interval '1 hour';

-- une fiche staff invitée sans date d'invitation (elle serait refusée)
select count(*) from staff_users where status = 'invited' and invited_at is null;
```

**Sept jours après** : les invitations non acceptées d'ici là ferment. La
cloche « Invitation expirée » sonne chez les détenteurs de
`b2b_companies:write` (client) ou de `staff_access:write` (équipe) à la
première tentative de la personne ; le geste de sortie est un **lien neuf**
depuis la fiche de la société, ou une réinvitation depuis l'annuaire.

⚠️ La boutique n'affiche pas encore le message du refus (`account.invitation.expired`) :
la personne voit des écrans en erreur, sans explication. C'est la cloche qui
prévient le commercial.

**Retour arrière** : aucun. Retirer `invited_at` / `accepted_at` rouvrirait
le trou que la migration ferme.

## Le push et la réception du catalogue — partis en X2

Les sections « Avant de déployer le fil v11 » et « Faire descendre les
mentions d'allergènes sur le catalogue B2B » décrivaient des gestes du push
(« Publier ») et de la boîte de réception (« Réception »). Les deux sont
retirés du code le 2026-10-17 (X2 de
[`catalogue-synchronise.md`](../catalogue/catalogue-synchronise.md) §6) : le
catalogue descend par ses faits, fiche par fiche. Le geste qui les remplace
est la **réémission** (ci-dessous) ; le contrôle, l'écran « Catalogue
publié ». Leur texte est dans l'historique
git.

## Réémettre le catalogue — une fiche, ou tout

Le **filet** des faits du catalogue
([`catalogue-synchronise.md`](../catalogue/catalogue-synchronise.md) §2) :
une fiche en retard sur la plateforme — vue sur « Catalogue publié » — se
répare en réémettant son fait. Depuis le 2026-10-18, c'est un **geste à
l'écran**, suivi comme un travail. Il demande **`pim_channels:write`** : sans
ce droit, les boutons ne s'affichent pas.

**Le geste** :

- **une fiche** : la fiche du référentiel, rail « Publication », carte
  « Réémettre vers la plateforme », bouton **Réémettre** ;
- **tout** : Référentiel › **Vue d’ensemble** (`/pim/catalogue`, depuis le
  2026-10-28 ; l’ancienne adresse `/pim/integration` y mène), carte
  « Réémettre le catalogue », bouton **Tout réémettre** — familles, puis
  fiches (une transaction chacune), puis les règles. Le 2026-10-17, 293
  articles en ~73 s.

La réponse part tout de suite ; l'écran relit le travail toutes les 1,5 s
jusqu'à ce qu'il soit **Terminée** ou **Arrêtée**. Fermer l'écran n'arrête
pas la réémission : la page Intégrations montre en s'ouvrant la dernière, et
la suit si elle tourne encore.

**Lire le compte rendu** (sur la carte, ou `GET /pim/channels/b2b/reemit/latest`) :

- **Fiches tentées** compte les fiches essayées, échecs compris ; **Fiches
  réussies** celles parties ;
- **Terminée** avec des fiches en échec : chacune est nommée avec sa raison,
  et mène à sa fiche — la réémettre seule depuis là ;
- **Arrêtée** : la raison est écrite sous l'état —
  - une **famille** en échec : avant la première fiche, rien n'est parti ;
    relancer ;
  - les **règles** en échec : toutes les fiches comptées sont parties ;
    relancer est sans risque ;
  - « **Interrompu par un redémarrage** du serveur » : le processus qui
    tenait le travail s'est arrêté (déploiement, plantage) ; les fiches
    comptées sont parties, relancer.
- « Une réémission de tout le catalogue est déjà en cours » (409) : en
  attendre l'issue sur la page Intégrations. Une fiche seule, elle, part
  même pendant un « tout ».

Sans écran (agent, ou API directe), le même geste :

```http
POST /pim/channels/b2b/reemit
{ "productId": "<id de la fiche>" }      → 202 { "id": "<travail>" }
GET  /pim/channels/b2b/reemit/<travail>  → le compte rendu
```

`productId` absent ou `null` = tout ; une fiche inconnue répond 404. Pour un
agent : `pim_catalog_reemit` puis `pim_catalog_reemission_status`
([`outils-webmcp-pim.md`](../pim/outils-webmcp-pim.md)).

**Contrôle** : une fiche vue sur « Catalogue publié » prouve **cette** fiche.
Pour « tout », comparer le nombre de fiches publiées au référentiel au nombre
d'articles servis sur « Catalogue publié » ; et la carte de santé `ops` (boîte
d'envoi vide, aucune lettre morte). **Retour arrière** : sans objet —
réémettre ne fait que republier l'état du référentiel, le plus récent gagne.

## Passer au prix pro saisi (lot S) — l'ordre, et le retour

> ⚠️ **Gestes (1), (2) et (3) retirés le 2026-10-27** (lots R2 et R3 de
> [`saisir-un-prix.md`](../pricing/saisie/saisir-un-prix.md)) :
> les routes `/pim/accounting-rules/*` et l'écran du rapport n'existent plus,
> le prix pro est toujours saisi (voir la section suivante). La production était déjà en « prix
> saisi » (constaté par Hugo le même jour). Une base encore en `ratio_ttc` qui
> passe au prix saisi fait sortir du catalogue pro toute déclinaison sans
> saisie : saisir ses prix pros d'abord. Le texte ci-dessous est l'état
> d'avant, gardé pour lire les faits `product.pro_price_prefilled` passés.

Lot S de [`plan-catalogue-synchronise-par-audience.md`](../catalogue/plan-catalogue-synchronise-par-audience.md).
Le prix pro HT **saisi** par déclinaison devient la seule source ; le rapport
pro / public n'est plus qu'une suggestion. Le code est déployé sans rien
changer de servi : une base qui a déjà une ligne de règles garde sa méthode
(`ratio_ttc`) jusqu'au geste (3). Les trois gestes sont à Hugo, **dans cet
ordre**, depuis _Règles comptables_ (ou par l'API, droit `pim_tax:write`).

🔴 **Le vrai basculement est le geste (2), pas le (3).** Une fois le
pré-remplissage écrit, chaque déclinaison a sa saisie, et la saisie prime :
**le prix public ne bouge plus le prix pro.** Monter un prix public après (2)
ne monte plus le prix pro, sur tout le catalogue. C'est l'objet du lot.

**1. Relire l'aperçu du pré-remplissage** — lecture seule :

```http
GET /pim/accounting-rules/pro-price-prefill
```

- `mismatches` vaut `0` (sous `ratio_ttc`, le HT pré-rempli doit être, au
  millicentime, celui que la boutique pro sert aujourd'hui) ;
- les lignes `no_vat_b2b` et `no_price` **ne sont pas remplies** : elles
  sortiront du catalogue pro au geste (3). Les compléter avant (taux `b2b` de
  la famille ou de la fiche, prix public), ou accepter leur sortie ;
- les lignes `aligned` suivent leur défaut (`followsSku`) ; `alignedCause` non
  nul dit pourquoi le défaut ne sera pas rempli, donc pourquoi elles sortiront.

**2. Écrire** :

```http
POST /pim/accounting-rules/pro-price-prefill
```

Refusé (`catalogue.pro_price_prefill.mismatch`) au moindre écart. La réponse
est l'aperçu relu : `toPrefill` vaut `0`. Un fait
`product.pro_price_prefilled` par déclinaison écrite. Entre (2) et (3), rien de
servi ne change.

**3. « Passer au prix saisi »** (le bouton de l'encart, ou) :

```http
PUT /pim/accounting-rules/pro-price-method
{ "method": "entered" }
```

Le catalogue est réémis. Après (3), seule une déclinaison **sans saisie** sort
du catalogue pro (motif `variant_sans_prix_pro`, ou `variant_sans_taux` quand
c'est le taux qui manque). Contrôle : l'écran « Catalogue publié » (la
parité est partie en X2), puis relire l'aperçu — `toPrefill` à `0`.

### Le retour arrière

**Le retour arrière d'un prix pro est une saisie**, fiche par fiche : corriger
le « Prix pro HT » de la déclinaison, ou l'effacer — sans saisie, la
déclinaison retombe sur le repli de la méthode (aucun sous « prix saisi »).

Revenir à `ratio_ttc` (`PUT …/pro-price-method { "method": "ratio_ttc" }`,
l'écran ne l'offre plus) est **illusoire après (2)** : la saisie prime, et ce
retour ne toucherait que les déclinaisons sans saisie. Il ne rend pas « le
prix public bouge le prix pro ».

## Avant de déployer « le prix pro est toujours saisi » (lot R3)

> ✅ **Clos.** Cette migration est en production depuis le déploiement du
> 2026-10-27. La table `pim.accounting_rules` est ensuite **supprimée** par
> `20261104110000_le_rapport_pro_quitte_la_base` (ordre de Hugo,
> 2026-11-04) : la requête ci-dessous ne s'exécute plus, et il n'y a plus
> rien à constater. La section reste pour l'histoire d'un déploiement.

Migration `20261027110000_le_prix_pro_est_toujours_saisi`
([`saisir-un-prix.md`](../pricing/saisie/saisir-un-prix.md)).
Elle **lève une exception** si `pim.accounting_rules` porte une méthode autre
que `entered`, avant toute écriture : cette version ne sait plus déduire le
prix pro du prix public, et basculer d'office retirerait du catalogue pro
toute déclinaison sans prix pro saisi. La production a été constatée en
« prix saisi » le 2026-10-27 ; la garde est un dernier filet, pas le geste.

**Avant de pousser, constater** sur la production (lecture seule) :

```sql
SELECT pro_price_method FROM pim.accounting_rules;
```

Aucune ligne, ou `entered` ⇒ déployer. `ratio_ttc` ⇒ **ne pas déployer** :
avec le binaire d'avant, saisir les prix pros des déclinaisons vendues aux
pros, puis « Passer au prix saisi » (section précédente), et seulement ensuite
déployer.

**Si la migration a échoué quand même** : Prisma l'inscrit en échec, et
**tous les déploiements suivants s'arrêtent sur `P3009`** (« migrate found
failed migrations ») tant qu'elle n'est pas résolue — y compris ceux qui ne
touchent pas au prix. La garde n'ayant rien écrit (elle lève avant le premier
`ALTER`), on la déclare annulée, à la main, avec l'URL directe de production :

```bash
pnpm --filter lfd-api exec prisma migrate resolve \
  --rolled-back 20261027110000_le_prix_pro_est_toujours_saisi
```

Puis faire le geste ci-dessus (prix saisis, « Passer au prix saisi »), et
redéployer : la migration repart de zéro. Ne **jamais** utiliser `--applied`
ici : la contrainte et le défaut ne seraient pas posés, et Prisma croirait
qu'ils le sont.

## Avant de déployer « le sur mesure au référentiel » (R3-1, `20261102240000_le_sur_mesure_au_referentiel`)

Doc d'état : [`catalogue/le-sur-mesure.md`](../catalogue/le-sur-mesure.md)
(bâti le 2026-11-02, **non déployé**). « Sur mesure » quitte le commerce
(`catalog_item_overrides.is_made_to_order`, colonne morte) pour la fiche du
référentiel (`pim.product.custom_recipe`), et descend par le fil v17 en
`catalog_items.custom_recipe`. La règle change : **sur mesure et attribué à
aucun compte, un article n'est plus servi à aucun pro** (D3). La migration
reporte l'ancien marqueur : une fiche dont UNE déclinaison était marquée
devient sur mesure en entier (accepté par Hugo, § 13.7).

**Avant de pousser, constater** sur la production (lecture seule) :

```sql
-- Les fiches qui deviendront sur mesure en entier alors qu'une partie
-- seulement de leurs déclinaisons était marquée :
SELECT ci.product_id,
       count(*) FILTER (WHERE o.is_made_to_order) AS marquees,
       count(*) AS declinaisons
  FROM public.catalog_items ci
  LEFT JOIN public.catalog_item_overrides o ON o.sku = ci.sku
 GROUP BY ci.product_id
HAVING bool_or(coalesce(o.is_made_to_order, false))
   AND NOT bool_and(coalesce(o.is_made_to_order, false));

-- Les articles marqués SANS réservation : ils sortiront du rayon de tous
-- les pros au déploiement (D3, D4). À attribuer avant, ou à assumer.
SELECT o.sku FROM public.catalog_item_overrides o
 WHERE o.is_made_to_order
   AND NOT EXISTS (SELECT 1 FROM public.catalog_item_reservations r WHERE r.sku = o.sku);
```

**L'ordre** (13.6-4) — et il ne se permute pas :

1. **la migration** (au déploiement, avant le démarrage du code) : les deux
   colonnes et le report ;
2. **le code R3-1** : un fait de fiche resté en boîte d'envoi, émis par le
   binaire d'avant, ne porte pas `customRecipe` — il laisse la colonne du
   commerce **intacte** au lieu de la réécrire `false` (sans quoi l'article
   reporté sortirait de S3 et serait servi au public) ;
3. **« Tout réémettre »** (section suivante) : chaque fiche repart avec sa
   case, lue au référentiel où la migration l'a reportée.

⚠️ **Le back-office** : la route `PUT /admin/catalog/:sku/made-to-order` est
retirée par R3-1. Tant que R3-2 (la case sur la fiche, « Attribuer… » dans
Catalogue publié) n'est pas déployé avec lui, le bouton « Sur mesure… »
répond 404 : déployer les deux ensemble.

**Contrôle** : après la migration,

```sql
SELECT (SELECT count(*) FROM pim.product WHERE custom_recipe) AS fiches,
       (SELECT count(DISTINCT ci.product_id) FROM public.catalog_items ci
          JOIN public.catalog_item_overrides o ON o.sku = ci.sku
         WHERE o.is_made_to_order) AS marquees_avant;
```

rend deux nombres égaux (sauf article orphelin, sans fiche au référentiel),
et l'article reporté sans réservation n'apparaît plus au rayon pro anonyme. **Retour arrière** :
`apps/lfd-api/prisma/rollback/20261102240000_le_sur_mesure_au_referentiel.sql` (le code
d'avant relit l'ancienne colonne, intacte ; une fiche cochée APRÈS le
déploiement n'y est pas — la requête de constat y est).

## Avant de déployer la bascule du défaut (`20261029180000_le_defaut_se_vend_sous_sa_reference`)

Doc d'état : [`catalogue/les-declinaisons.md`](../catalogue/les-declinaisons.md), « La référence de vente »
(révision 3, **sans alias** — décision de Hugo du 2026-10-29 ; bâtie, **non
déployée**). La migration réécrit PARTOUT la référence produit d'un défaut
(`PAI-001`) vers celle de sa déclinaison (`PAI-001-1`) : commandes, bons,
paniers, brouillons, fournil, colisage, livraison, compteurs, réglages —
l'inventaire est au § 16. Les **documents émis** (factures, arrêtés) ne sont
PAS réécrits : ils sont figés. Elle ouvre par un **garde-fou** qui
refuse, sans rien écrire, s'il trouve : une décision tarifaire sur une
référence produit, un changement de défaut déjà joué
(`product.default_variant_changed`), une fiche à deux défauts, une **facture
ou un arrêté émis** qui porte une référence produit, ou une **collision** (une
commande, un réassort, une journée, une alerte de stock vivante qui porte les
deux références). Elle finit par un **contrôle** : s'il reste une référence produit
dans une colonne inventoriée, tout est annulé. La table
`sale_sku_alias` est restée, vide, un déploiement ; elle est supprimée par
`20261030140000_la_table_des_anciennes_references_part` (2026-10-30). Un retour
arrière de la bascule APRÈS cette migration doit d'abord la recréer vide, à
l'identique de `20261029080000`.

**Le journal suit, dans le même déploiement** :
`20261030100000_le_journal_parle_la_reference_de_vente` (décision de Hugo du
2026-10-30) réécrit les faits de `growth.activity_events` aux chemins où une
charge porte une référence de vente (inventaire au § 16, « Corrections », 6) ;
les faits `product.*` gardent la référence de la fiche. Rejouable ; elle
annule tout s'il reste une référence produit à un chemin inventorié (une
fiche sans défaut) — même geste qu'un refus de la bascule, avec son nom :
`prisma migrate resolve --rolled-back 20261030100000_le_journal_parle_la_reference_de_vente`.
Le script de constat la compte (`faits_du_journal_a_traduire`, informatif).

**Quand** : sur un « pousse main » de Hugo, **un jour sans service ouvert, la
boutique au calme**. Entre `migrate deploy` et l'image neuve (une à deux
minutes, étape « Attendre que l'image neuve serve »), l'ancien code tourne sur
les données réécrites : il vend encore sous `PAI-001` et ne connaît pas
`PAI-001-1`, donc **une commande portant un article par défaut est refusée**
pendant cette fenêtre — et une ligne qu'il écrirait sous `PAI-001` après le
contrôle de fin ne serait plus jamais traduite (il n'y a pas d'alias).

**Avant de pousser, constater** sur la production, en lecture seule — le
script compte tout ce que le garde-fou comptera, dans une transaction
`READ ONLY` annulée :

```bash
DATABASE_LFD_URL='<URL directe de production>' node dev-toolbox/ops/check-default-sku-switch.mjs
```

Il faut 0 sur chaque ligne bloquante. Les mêmes constats, à la main :

```sql
SELECT count(*) FROM growth.activity_events WHERE type = 'product.default_variant_changed';
-- Les décisions tarifaires sur une référence produit (doit rendre 0) :
SELECT count(*) FROM public.price_rules r
 WHERE r.scope_type IN ('product', 'variant')
   AND r.scope_id IN (SELECT i.product_sku FROM public.catalog_items i
                       WHERE NOT EXISTS (SELECT 1 FROM public.catalog_items s
                                          WHERE s.sku = i.product_sku));
-- Les commandes qui portent les deux références (collision, doit rendre 0) :
SELECT o.order_number
  FROM public.orders o
  JOIN public.order_lines a ON a.order_id = o.id
  JOIN public.catalog_items i ON i.product_sku = a.sku AND i.is_default
  JOIN public.order_lines b ON b.order_id = o.id AND b.sku = i.sku
 LIMIT 20;
```

Un changement de défaut compté ⇒ **ne pas déployer** : réécrire vers le défaut
d'aujourd'hui ferait mentir le passé d'avant ce changement, et le garde-fou
refusera quoi qu'on fasse ensuite (le journal ne s'efface pas). C'est la
question Q2 du plan, à trancher par Hugo. Une décision ou une collision ⇒ la
corriger d'abord (archiver la décision ; corriger la commande nommée).

**Si le garde-fou ou le contrôle refuse quand même** : l'étape « Migrer la
base » échoue, `wrangler deploy` ne part pas, l'ancienne version reste en
ligne sur des données intactes (rien n'a été écrit : le refus annule la
transaction). Le message dit chaque cas et au plus cinq exemples. Mais Prisma
inscrit la migration en échec, et **tous les déploiements suivants de l'API
s'arrêtent sur `P3009`**. Faire le geste que le message nomme, puis, sur le
poste de Hugo, à la racine du dépôt, avec l'URL **directe** de production (la
valeur du secret `DATABASE_LFD_PROD_DIRECT_URL`) :

```bash
DATABASE_LFD_URL='<URL directe de production>' pnpm --filter lfd-api exec \
  prisma migrate resolve --rolled-back 20261029180000_le_defaut_se_vend_sous_sa_reference
```

et relancer le déploiement (`gh workflow run deploy_lfd_api.yml --ref main`) :
la migration repart de zéro. Jamais `--applied` : rien ne serait réécrit, et
Prisma croirait que tout l'est.

**Si `wrangler deploy` échoue après une migration réussie** : l'ancien code
tourne sur des données réécrites, et refuse toute commande d'un article par
défaut (ci-dessus). Relancer d'abord le déploiement — la migration est déjà
inscrite, l'étape répond `No pending migrations` et passe à `wrangler`. Si
l'image ne part toujours pas, **défaire la bascule** : jouer à la main, une
fois, par l'URL directe, le retour arrière écrit
[`apps/lfd-api/prisma/rollback/20261029180000_le_defaut_se_vend_sous_sa_reference.sql`](../../apps/lfd-api/prisma/rollback/20261029180000_le_defaut_se_vend_sous_sa_reference.sql)
(Prisma ne lit pas ce dossier), puis celui du journal :

```bash
psql '<URL directe de production>' -v ON_ERROR_STOP=1 \
  -f apps/lfd-api/prisma/rollback/20261029180000_le_defaut_se_vend_sous_sa_reference.sql
psql '<URL directe de production>' -v ON_ERROR_STOP=1 \
  -f apps/lfd-api/prisma/rollback/20261030100000_le_journal_parle_la_reference_de_vente.sql
```

C'est la même réécriture, carte inversée (`PAI-001-1 → PAI-001`) ; il refuse,
sans rien écrire, si un changement de défaut a été joué, si une décision est
posée sur `PAI-001-1`, si une facture ou un arrêté émis depuis porte
`PAI-001-1`, ou sur une collision. **Il ne défait pas tout** : les réglages
supprimés parce que la cible l'emportait et les compteurs d'audience
additionnés ne reviennent pas. Sans table de traduction, une
commande passée sous `-1` après la bascule repasse elle aussi sous `PAI-001` :
le retour n'est sans surprise qu'**avant la première commande passée sous
`-1`**. La table `sale_sku_alias` n'est pas concernée (la bascule ne l'écrit pas). La
migration reste inscrite « appliquée » : ne pas la résoudre ; rebasculer plus
tard demandera une **nouvelle** migration, et un `revert` du commit de la
bascule avant tout autre déploiement de l'API.

**Contrôle** après une bascule réussie : `SELECT count(*) FROM
public.order_lines l JOIN public.catalog_items i ON i.product_sku = l.sku AND
i.is_default;` rend 0, et un article par défaut se commande sous `PAI-001-1`.

**En développement** : le garde-fou des décisions s'éteint sur `lfc_b2b_dev` et
les bases `lfc_b2b_test*` (des décisions de semis et des changements de défaut
essayés y existent) ; les collisions et le contrôle de fin, eux, comptent
partout. Une base de dev sous un autre nom :
`ALTER DATABASE <nom> SET lfd.default_sku_switch_guard = 'off';` puis relancer,
ou `'strict'` pour l'éprouver. Le semis de dev traduit ses références produit
(`VIE-001`) vers celle du défaut
(`apps/lfd-api/src/dev/seeding/sale-references.seed.ts`).

## Basculer les opérations au commerce — l'ordre, et le retour

**Fait le 2026-10-16** (0 opération au référentiel, rien à reprendre).
L'interrupteur `OPERATIONS_AT_COMMERCE` est retiré du code le 2026-10-17 (X1 de
[`catalogue-synchronise.md`](../catalogue/catalogue-synchronise.md) §6), et
`/pim/operations` entier par X4 le même jour : la route n'existe plus
(aucun contrôleur ne la déclare, vérifié le 2026-10-17). Le
retour arrière est un revert suivi d'un redéploiement.

## Transférer le droit du catalogue (`b2b_catalog` → `lfc_catalog`) — l'ordre, et la condition de L2

Plan : [`plan-droit-lfc-catalog.md`](../droits-et-permissions/plan-droit-lfc-catalog.md).
Le lot L1 (bâti le 2026-10-16) ajoute la ressource « Catalogue publié »
(`lfc_catalog`, migration `20261016100000_le_droit_du_catalogue_publie`) **sans
l'accorder à personne** et **sans déplacer aucune garde** : les écrans du
catalogue restent sous « Catalogue vendu » (`b2b_catalog`). Aucune migration ne
recopie un droit, et il n'y a pas de bouton « tout recopier ».

**1. Déployer L1.** Rien ne change pour personne.

**2. Ouvrir l'aperçu** : Admin › Rôles, carte « Transfert : Catalogue vendu →
Catalogue publié » (ou `GET /admin/staff-access/catalog-right-transfer`, sous
`staff_access:read`). Une ligne par rôle (archivés compris) et par dérogation
qui porte l'un des deux droits.

**3. Pour chaque ligne, à l'écran, dans cet ordre :**

- **Rôle** (`/admin/staff-roles` › Modifier) : accorder « Catalogue publié »
  **au même niveau** que « Catalogue vendu », enregistrer ; **puis** retirer
  « Catalogue vendu », enregistrer. Le rôle archivé se traite aussi : remis en
  service après L2, il rendrait ce qu'il portait.
- **Dérogation** (fiche de la personne) : recopier la même dérogation sur
  « Catalogue publié », **même action, même effet**, puis retirer celle sur
  « Catalogue vendu ». ⚠️ Un **retrait** non recopié (« retrait à recopier »)
  est un accès **gagné** à la bascule, dès que le rôle reçoit le nouveau droit.

**4. La condition de L2** : l'aperçu affiche **« Sans écart »** (`clear: true`),
c'est-à-dire qu'aucun rôle ni aucune dérogation ne porte plus `b2b_catalog`, et
que chacun tient `lfc_catalog` au même niveau et au même effet. Tant que ce
n'est pas le cas, **ne pas déployer L2** : un rôle oublié y perd le catalogue.

⚠️ **La fenêtre sans catalogue est ACCEPTÉE** (Hugo, 2026-10-16, option a).
Entre le retrait de « Catalogue vendu » et le déploiement de L2, les écrans du
catalogue sont **fermés** à ceux qui l'ont perdu (les gardes sont encore sur
l'ancien droit). Le geste est donc : retirer « Catalogue vendu » à l'écran,
**puis déployer L2 dans la foulée** — pas le lendemain.

**5. Déployer L2** (bâti le 2026-10-16). Les gardes passent sur
`lfc_catalog`, serveur et front. `b2b_catalog` devient **retiré** : il reste
lisible en base (sans quoi un rôle qui le porterait encore perdrait TOUS ses
droits), mais il n'ouvre plus rien, ni par un rôle ni par une dérogation, et
ne s'accorde plus — le serveur refuse (400 `staff.resource_retired`) de
l'ajouter ou d'en changer le niveau. Une ligne oubliée se voit à l'écran des
rôles ou sur la fiche, marquée « Retiré — à enlever », et le seul choix
proposé est de l'enlever. Les nouvelles notifications par audience
s'adressent à `lfc_catalog:*`.

**Les notifications** : l'aperçu compte celles d'audience `b2b_catalog:*`
encore non lues. Elles ne seront plus visibles après L2 (décision du
2026-10-16 : perdues, sans réadressage) — les lire avant si elles comptent.

**Retour arrière** : avant L2, rien à défaire (la valeur d'enum reste, inutilisée).
Après L2, redéployer L1 rouvre les gardes sur `b2b_catalog` — qui n'est plus
porté par personne : il faut le réaccorder à l'écran (l'écran de L1 le
propose encore ; celui de L2 non).

## Déployer la fidélité en Gestion Boutique (`lfc_loyalty`) — F1 et F2 ensemble

Plan : [`plan-fidelite-en-gestion-boutique.md`](../comptabilite/fidelite/plan-fidelite-en-gestion-boutique.md).
F1 (migration `20261016230000_le_droit_de_la_fidelite`, valeur d'enum seule,
aucun droit accordé) et F2 (l'écran `/fidelite`, la route `admin/loyalty`,
toutes les gardes sur `lfc_loyalty`) partent **ensemble** sur `main` (Hugo,
2026-10-16).

**1. Déployer.** Dès lors, la fidélité n'est plus en Comptabilité :
`b2b_accounting` garde tout le reste, mais **n'ouvre plus la fidélité**.

**2. Juste après, à l'écran `/admin/staff-roles`** : accorder « Fidélité »
(`lfc_loyalty`) aux rôles qui **gèrent la boutique** — lecture pour voir,
écriture pour régler, ajuster un solde, annuler un bon. Jamais par migration.
⚠️ **La comptabilité ne la garde pas** (Hugo, 2026-10-16) : ne pas l'accorder
au rôle comptable par réflexe.

⚠️ **La fenêtre est ACCEPTÉE** (Hugo, 2026-10-16) : entre le déploiement et
cet accord, **seul le superadmin ouvre la fidélité**. Rien n'est perdu ni
gagné — un rôle sans le droit voit l'entrée disparaître et reçoit 403 sur
`admin/loyalty` ; le gain de points et le passage de nuit
(`admin/loyalty/sweep`) ne dépendent d'aucun droit staff et continuent.

**Retour arrière** : redéployer l'état d'avant F2 rouvre la fidélité sous
`b2b_accounting`. La valeur d'enum reste, inutilisée.

## Déployer le lot D — le prix ne se décide plus sur la plateforme

Lot D de [`plan-catalogue-synchronise-par-audience.md`](../catalogue/plan-catalogue-synchronise-par-audience.md)
(2026-10-15). Les routes `PUT|DELETE admin/catalog/:sku/price` et
`:sku/public-price` disparaissent ; le prix servi devient celui du
référentiel. **Aucune migration** : les colonnes
`catalog_item_overrides.price_millicents` et `decided_public_ttc_cents`
restent en base, ni lues ni écrites, et aucune ligne n'est supprimée.

🔴 **Ce qui change de servi dès le déploiement** : un article dont le prix
avait été remplacé sur la plateforme se vend au prix du référentiel.

**1. Avant de pousser `main` — le relevé en production** (lecture seule) :

```sql
select count(*)
  from public.catalog_item_overrides
 where price_millicents is not null or decided_public_ttc_cents is not null;

select o.sku, i.name, o.price_millicents, i.price_millicents as referential_millicents,
       o.decided_public_ttc_cents, i.public_ttc_cents as referential_ttc_cents,
       o.decided_by, o.decided_at
  from public.catalog_item_overrides o
  join public.catalog_items i on i.sku = o.sku
 where o.price_millicents is not null or o.decided_public_ttc_cents is not null
 order by o.sku;
```

- **Zéro ligne ⇒ déployer.**
- **Des lignes ⇒** Hugo choisit celles à garder, et les **reporte en prix pro
  HT saisi** dans les fiches du référentiel (lot P) **avant** le déploiement.
  Garder la sortie de la seconde requête : c'est la seule liste des prix qui
  cessent d'être servis.

**2. Après le déploiement — retracer** (droit d'écriture du catalogue,
`b2b_catalog:write`, journalisé) :

```http
POST /admin/catalog/prices/retrace
```

Réponse `204`. Le tarificateur relit les prix passés dans l'historique
(`catalog_price_history`), dont la dernière ligne d'un article était peut-être
l'ancien prix décidé : sans ce geste, une lecture datée — le tableau de
tarification, un devis à une date — rendrait ce prix indéfiniment pour un
article que rien ne touche. Le geste écrit une ligne pour chaque article vendu
dont la dernière trace diffère du référentiel, et rien d'autre. Un fait
`catalog_price_history.retraced` liste les SKU au journal.

**Contrôle** — un second appel n'écrit rien (aucun nouveau fait), et :

```sql
select count(*)
  from public.catalog_items i
  join lateral (
    select price_millicents from public.catalog_price_history h
     where h.sku = i.sku order by recorded_at desc limit 1
  ) last on true
 where i.withdrawn_at is null and last.price_millicents <> i.price_millicents;
```

rend `0`.

**Retour arrière** : redéployer la version précédente rend les routes et la
lecture des colonnes, qui n'ont pas bougé. Les lignes retracées restent dans
l'historique — elles disent le prix réellement servi pendant l'intervalle.

## La dérive de schéma avant migration — en mode bloquant

**En clair.** Avant « Migrer la base », le déploiement de l'API compare la base de
production à ce que ses migrations **déjà appliquées** décrivent (étape « Vérifier
la dérive de la base », lecture seule). Un écart — une table que les migrations
créent et que la base n'a pas, un index posé à la main — est listé dans le
journal de l'étape et **arrête** le déploiement avant toute écriture : la
production est en mode bloquant (`MIGRATION_DRIFT_MODE=enforce`) depuis le
2026-11-13, avec **0 écart** constaté et aucune inscription dans
`known-drift.json`. `enforce` est aussi le défaut du workflow : supprimer la variable ne
désarme pas la porte. En mode rapport (`report`, posé explicitement), l'écart
n'est qu'un avertissement jaune.

**Si le déploiement s'arrête sur la dérive** : lire chaque `✗` du journal de
l'étape, puis corriger la base par une migration ou inscrire l'écart (étape 2
ci-dessous). Repasser en `report` n'est qu'un geste de dépannage, à défaire au
déploiement suivant.

**Technique.** `dev-toolbox/ci/migration-drift.mjs` lit `prisma migrate status`
pour exclure les migrations en attente, rejoue les autres sur une base fantôme
(Postgres dans le runner) et lance
`prisma migrate diff --from-migrations <appliquées> --to-config-datasource --script`.
Chaque instruction rendue est un écart ; celles inscrites dans
`apps/lfd-api/prisma/known-drift.json` (avec leur `reason`) sont retirées.

Passer en mode bloquant (fait le 2026-11-13) :

1. Lire le journal de l'étape au dernier déploiement : chaque `✗` est
   l'instruction qui ramènerait la base à ses migrations.
2. Pour chacun : **corriger la base** (une migration qui la remet d'aplomb), ou
   l'**inscrire** dans `apps/lfd-api/prisma/known-drift.json` — `statement` recopiée du journal,
   `reason` qui dit pourquoi on la tolère. Ne jamais appliquer le script à la
   main sans relecture : il peut contenir des `DROP`.
3. Redéployer et vérifier « Aucun écart non inscrit ». Une ligne « inscrit mais
   plus constaté » est une inscription à retirer.
4. GitHub → Settings → Secrets and variables → Actions → **Variables** :
   `MIGRATION_DRIFT_MODE` = `enforce`. Revenir au rapport seul : la mettre à
   `report` (la supprimer laisse le défaut, `enforce`).

En mode bloquant, une comparaison qui n'a pas pu se faire (base fantôme qui ne
démarre pas, Prisma en erreur) arrête aussi le déploiement ; en mode rapport,
elle n'est qu'un avertissement.

## Si une migration échoue en production — l'exemple de `nutrition_declaration` (2026-11-12)

**En clair.** Le 2026-11-12, l'étape « Migrer la base » a échoué sur
`20261112210000_le_journal_du_referentiel` : la migration posait un
déclencheur sur `pim.nutrition_declaration`, une table qui n'existe plus en
production. Postgres a répondu `42P01` (relation inexistante) et **toute la
migration a été annulée** : rien n'a été écrit. Mais Prisma l'a inscrite
« commencée, jamais finie » dans `_prisma_migrations`, et refuse tout
déploiement suivant (`P3009`) tant que cette ligne reste. La migration a été
corrigée dans le dépôt (la table retirée de la liste, `ee0e9055c`), puis la
ligne marquée annulée, et le déploiement suivant l'a rejouée en entier.

**Le geste**, dans la console Prisma de la base de production (éditeur de
requêtes), avec le nom exact de la migration :

1. Lire la ligne, et vérifier qu'elle est bien la seule dans cet état :

   ```sql
   SELECT migration_name, started_at, finished_at, rolled_back_at, logs
   FROM _prisma_migrations
   WHERE finished_at IS NULL AND rolled_back_at IS NULL;
   ```

2. Seulement si `logs` dit que l'échec a tout annulé (une erreur Postgres
   dans une migration sans `COMMIT` intermédiaire) — sinon, une partie est
   écrite, et c'est une réparation à décider, pas ce geste :

   ```sql
   UPDATE _prisma_migrations
   SET rolled_back_at = now()
   WHERE migration_name = '20261112210000_le_journal_du_referentiel'
     AND finished_at IS NULL
     AND rolled_back_at IS NULL;
   ```

   Les deux conditions empêchent de toucher une migration finie ou déjà
   marquée. Le résultat doit être `UPDATE 1`. C'est ce que fait
   `prisma migrate resolve --rolled-back <nom>`, sans ouvrir de poste vers la
   base de production.

3. Corriger la migration dans le dépôt (elle n'a jamais été appliquée : son
   contenu peut encore changer), pousser, redéployer. « Migrer la base » la
   rejoue en entier.

**Avant une migration qui pose des déclencheurs** sur une liste de tables,
vérifier qu'elles existent toutes en production (lecture seule, même
console). Toute ligne rendue est une table absente, à retirer de la
migration avant de déployer :

```sql
SELECT t AS table_absente
FROM unnest(ARRAY['product', 'product_variant', 'nutrition_values']) AS t
WHERE to_regclass(format('%I.%I', 'pim', t)) IS NULL;
```

(remplacer le schéma et la liste par ceux de la migration). La vérification
de la dérive avant migration (section précédente) aurait listé l'écart —
`nutrition_declaration` créée par les migrations, absente de la base — dès
son passage en mode bloquant : c'est elle qui tient ce cas à l'avenir.

## Retirer l'objet partagé `DayVersions`

La migration de classe `v3` de `apps/lfd-api/wrangler.jsonc`
(`new_sqlite_classes: ["DayVersions"]`) **ne se défait pas par un revert**.
Retirer l'objet demande, dans l'ordre : retirer le code de l'API qui
l'appelle, puis la liaison, puis une migration `deleted_classes:
["DayVersions"]` dans un nouveau tag. Sans l'objet (adresse absente), l'API
lit la base : la porte des versions reste servie
([`../caching-usage/le-cache-du-back-office.md`](../caching-usage/le-cache-du-back-office.md) § 3).

## Si l'API refuse de démarrer : `persistence.migrations_pending`

Symptôme : au démarrage, `La base de données est en retard de N migration(s) : …`
et le processus sort en code 1. Aucune requête n'a été servie.

C'est **voulu**. L'API compare, à l'ouverture de la connexion, les dossiers de
`prisma/migrations` au journal `_prisma_migrations`. Une base en retard ne se
signalait auparavant qu'à l'usage — un 500 `persistence.schema_out_of_sync` sur
la première route touchant une table absente, le reste de l'app paraissant
saine. On servait donc une base à trous sans le savoir.

```bash
pnpm --filter lfd-api exec prisma migrate deploy
```

En déployé, ce message ne devrait jamais apparaître : l'étape « Migrer la base »
précède la mise en ligne de l'image. S'il apparaît, c'est que le déploiement a
sauté cette étape ou visé une autre base — vérifier `DATABASE_LFD_URL` avant
toute chose, et que `DATABASE_LFD_PROD_DIRECT_URL`
(celle de la migration) désigne **la même base** que lui.

⚠️ Le contrôle ne s'alarme **que de ce qui manque**. Une base plus avancée que
le code démarre sans broncher : c'est l'état normal d'un retour en arrière
applicatif, et refuser de démarrer là interdirait la manœuvre même qui répare
une mise en production ratée.

## Si « Migrer la base du référentiel » échoue

Symptôme : `relation "b2b_channel_binding" already exists`, ou un autre objet
déjà présent.

Cause : la production porte l'objet parce qu'il y a été posé par un `db push`,
sans passer par une migration. `migrate deploy` refuse alors d'avancer — et
c'est ce qu'on veut : il bloque plutôt que de forcer.

Reprise, une migration à la fois :

```bash
pnpm --filter lfd-api exec prisma migrate resolve \
  --applied 20260817083828_canal_b2b_appartenance
```

`resolve --applied` marque la migration comme jouée **sans exécuter son SQL**.
Ne l'utiliser qu'après avoir vérifié que l'objet existe bel et bien et qu'il a
la forme attendue — sinon on inscrit un mensonge dans `_prisma_migrations`, et
la prochaine migration s'appuiera dessus.

## Si une écriture est refusée par « allergène officiel : … »

Symptôme : une écriture sur `pim.allergen_entry` ou `pim.allergen_category`
échoue avec un `SQLSTATE 23001` et l'un de ces deux messages, sans qu'aucun code
TypeScript ne les ait levés :

```
ERROR:  allergène officiel : suppression refusée (SH)
ERROR:  allergène officiel : SH est réglementaire et ne se modifie pas
CONTEXT:  PL/pgSQL function pim.refuse_official_allergen_write() line 12 at RAISE
```

C'est **voulu**. Les 15 catégories et les 30 codes GS1 semés par
`20260902120000_referentiel_allergenes` sont du droit (annexe II du règlement UE
1169/2011), et un trigger `BEFORE UPDATE OR DELETE … WHEN (OLD.official)` les
gèle **en base** : `code`, `key`, `name`, `category_id`, `inco_category`,
`official` et `archived_at`. Ni un `psql` d'astreinte ni une migration future
n'y touchent. Seul `position` reste libre — l'ordre d'affichage n'a pas de
portée réglementaire.

Le geste normal n'est pas de forcer, c'est de **créer une entrée maison**
(`official = false`) : son libellé et sa catégorie se modifient, elle s'archive, et ce
trigger ne la voit même pas. Seul son code est gelé, par `allergen_entry_code_lock`.

⚠️ **On ne neutralise pas le verrou en passant `official = false`** : cette
colonne est gelée elle aussi, précisément pour fermer cette porte-là. Et
`archived_at` l'est pour la même raison — ici l'archivage EST la suppression
(`CLAUDE.md` §3), donc archiver un allergène réglementaire reviendrait à le
retirer de la saisie par la porte de derrière.

## Corriger une ligne officielle du référentiel d'allergènes

Symptôme : un code, un rattachement ou une mention d'étiquette semés à tort — un
libellé faux sur une étiquette est un défaut de conformité, pas une coquille.

Le geste, **dans UNE migration** — donc dans une transaction, donc tout ou rien :

```sql
DROP TRIGGER allergen_entry_official_lock ON pim.allergen_entry;

UPDATE pim.allergen_entry
   SET name = '{"fr": "…", "en": "…"}'
 WHERE code = 'SH';

CREATE TRIGGER allergen_entry_official_lock
  BEFORE UPDATE OR DELETE ON pim.allergen_entry
  FOR EACH ROW WHEN (OLD.official)
  EXECUTE FUNCTION pim.refuse_official_allergen_write();
```

Le trigger jumeau des catégories s'appelle `allergen_category_official_lock` et
tient à `pim.refuse_official_allergen_category_write()`.

🔴 **Corriger le `code` lui-même demande un geste de plus**, dans la même
migration : les ingrédients le recopient dans `ingredient_allergen.entry_code`, qui se
corrige avec lui. Les fiches produit le gardent aussi (`variant_allergens`) : les relire
avant de corriger. Pour un allergène **maison**, le verrou à supprimer puis recréer est
un autre :

```sql
DROP TRIGGER allergen_entry_code_lock ON pim.allergen_entry;
-- … la correction, dans les deux tables …
CREATE TRIGGER allergen_entry_code_lock
  BEFORE UPDATE ON pim.allergen_entry
  FOR EACH ROW WHEN (NOT OLD.official AND NEW.code IS DISTINCT FROM OLD.code)
  EXECUTE FUNCTION pim.refuse_allergen_code_change();
```

Ce qui se casse si on l'oublie :

- **Corriger à la main en production**, hors migration : la prod et le semis de
  la migration divergent en silence. Toute base neuve — clone de dev, base
  jetable des e2e, reconstruction — reçoit la valeur **fausse**, et le test
  d'intégrité de `test/pim-allergens.e2e-spec.ts` reste vert puisqu'il compare
  la table à la même constante.
- **Recréer le trigger dans une autre migration que celle qui le supprime** :
  entre les deux, la table est sans verrou, et la fenêtre ne se referme que le
  jour où quelqu'un s'en souvient.
- 🔴 **Supprimer un code plutôt que le corriger** : la base ne refuse plus d'effacer un
  allergène maison cité par un ingrédient, sauf sur les lignes d'avant, qui portent encore un
  `entry_id`. Chercher d'abord son code dans
  `ingredient_allergen.entry_code`, puis dans les déclarations produit
  (`variant_allergens`) : aucune clé étrangère ne protège l'un ni l'autre, et le
  code effacé devient un code inconnu à la projection.

## Retirer le référentiel d'allergènes — l'ordre de démontage

Symptôme : il faut défaire `20260902120000_referentiel_allergenes` (retour
arrière complet, avant que quoi que ce soit d'autre ne s'appuie dessus).

L'ordre n'est pas un goût, c'est la seule séquence que Postgres accepte sans
`CASCADE` :

```sql
DROP TRIGGER allergen_entry_official_lock ON pim.allergen_entry;
DROP TRIGGER allergen_category_official_lock ON pim.allergen_category;
DROP TRIGGER allergen_entry_code_lock ON pim.allergen_entry;

DROP FUNCTION pim.refuse_allergen_code_change();
DROP FUNCTION pim.refuse_official_allergen_write();
DROP FUNCTION pim.refuse_official_allergen_category_write();

DROP TABLE pim.ingredient_allergen;
DROP TABLE pim.allergen_entry;
DROP TABLE pim.allergen_category;
```

Puis **retirer les trois modèles de `prisma/schema/pim/regulatory-sheet.prisma`**
(`AllergenCategory`, `AllergenEntry`, `IngredientAllergen`), leurs trois lignes
de `src/platform/database/schema-ops.counter.ts`, et régénérer le client.

Ce que chaque inversion donne, et pourquoi l'erreur envoie chercher ailleurs :

- **Fonction avant trigger** — `cannot drop function
pim.refuse_official_allergen_write() because other objects depend on it`.
  Postgres suggère `CASCADE` ; l'accepter emporte le trigger de l'autre table
  sans le dire.
- **`allergen_category` avant `allergen_entry`** — `constraint
allergen_entry_category_id_fkey … depends on table` : le `RESTRICT` impose de
  descendre des enfants vers les parents.
- **`allergen_entry` avant `ingredient_allergen`** — même refus, par
  `ingredient_allergen_entry_id_fkey`.
- **Modèles laissés dans `prisma/schema/pim/regulatory-sheet.prisma`** — le client reste généré contre des
  tables disparues : `prisma.allergenEntry` existe encore côté types et échoue
  au premier appel, en `42P01` (relation inexistante), c'est-à-dire au pire
  moment et loin de la cause.

Note pour ne pas chercher au mauvais endroit : le trigger ne se déclenche ni sur
`DROP TABLE` ni sur `TRUNCATE` — ce sont des triggers de **ligne**. Ce qu'on
libère en supprimant les triggers d'abord, ce sont les **fonctions**, pas les
tables.

## Basculer le back-office vers `lfd-backoffice`

Cloudflare **ne renomme pas** un projet Pages. Le workflow en crée donc un neuf,
et l'ancien continue de servir jusqu'à ce que tu le supprimes — c'est ce qui
rend la bascule sans coupure, à condition de laisser les DEUX origines ouvertes
pendant la traversée.

1. **Auth0**, application « LFC B2B Admin » → **AJOUTER** (sans retirer)
   `https://lfd-backoffice.pages.dev` dans _Allowed Callback URLs_, _Logout
   URLs_ et _Web Origins_. Sans ça, la connexion échoue sur la nouvelle adresse.
2. **Fusionner.** Le front se déploie sur le projet neuf, le backend repart avec
   les deux origines autorisées.
3. 🔴 **LIRE L'URL RÉELLEMENT SERVIE** dans le journal du workflow. Si le nom
   court était pris, Cloudflare a suffixé le sous-domaine **sans rien dire** —
   l'accident `lfc-b2b` → `lfc-b2b-eu7`, qui a laissé la boutique hors CORS
   pendant des jours. Corriger `PROD_FRONT_ORIGINS.b2bAdminFront` si besoin, et
   redéployer le backend.
4. **Vérifier** : se connecter sur la nouvelle adresse, et regarder qu'un appel
   d'API rend bien un `access-control-allow-origin`.
5. **Puis seulement** : passer `LFD_BACKOFFICE_URL` à la nouvelle adresse
   (les liens des e-mails staff), retirer l'ancienne origine de `PROD_CORS_ORIGINS`,
   retirer l'ancienne URL d'Auth0, supprimer le projet Pages `lfc-b2b-admin`.

⚠️ L'étape 5 est celle qu'on oublie, **parce que tout marche sans elle**. Une
origine laissée en CORS est une origine dont on ne relit plus le contenu
déployé.

## Mettre en service les notifications poussées

Une seule fois, et dans cet ordre.

1. **Générer la paire**, sur ton poste :

   ```bash
   npx web-push generate-vapid-keys
   ```

   Elle identifie ce serveur auprès des services de push. **Garde-la** : la
   régénérer invalide tous les abonnements existants (cf.
   [`secrets-et-variables.md#3-ter`](secrets-et-variables.md)).

2. **Poser les valeurs dans GitHub**, du terminal vers l'interface directement :
   `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` en **Secrets**, `VAPID_SUBJECT` en
   **Variable** si tu veux autre chose que le défaut.

3. **Redéployer le backend.** Un secret posé ne redémarre aucun container : les
   `envVars` ne sont lues qu'au démarrage, et seule une image neuve en déclenche
   un.

4. **Vérifier que la capacité s'est allumée** — elle ne doit plus figurer dans
   l'inventaire :

   ```bash
   curl -s https://<api>/admin/ops/capabilities -H "x-lfc-recompute-token: <jeton>"
   ```

5. **Vérifier depuis un téléphone**, et c'est la seule vraie preuve : ouvrir le
   back-office, l'ajouter à l'écran d'accueil, rouvrir **depuis l'icône**, puis
   Obtenir l'app mobile → Activer les notifications.

### Les trois contextes, et ce que chacun peut

|                               | Notifications | Pourquoi                                            |
| ----------------------------- | ------------- | --------------------------------------------------- |
| Écran d'accueil (iOS/Android) | **oui**       | le seul contexte qu'Apple autorise depuis 16.4      |
| Onglet de navigateur          | Android oui   | iOS refuse hors installation, et **en silence**     |
| Dans la suite (iframe)        | **non**       | un cadre tiers ne peut pas demander la permission   |
| Coque Capacitor (iOS)         | **non**       | sa WebView n'expose pas l'API Push — c'est un recul |

L'écran « Obtenir l'app mobile » dit lequel de ces cas il est en train de vivre,
plutôt que d'offrir un bouton qui échoue. Vérifier après déploiement que le
manifeste sort bien avec un type JSON, sans quoi Chrome refuse l'installation :

```bash
curl -sI https://<admin>/manifest.webmanifest | grep -i content-type
```

⚠️ **Rien de tout cela n'est testable en local.** Web Push exige HTTPS et une
origine réelle, et sur iPhone l'abonnement n'est possible qu'une fois l'app
installée sur l'écran d'accueil — Safari refuse en **silence** avant cela. C'est
le même profil que le webhook Resend : la chaîne ne se vérifie qu'en ligne.

## Les anciens liens de paiement Stripe Checkout

Les **liens de paiement libres** se paient par la porte du bloc `payment`
([`les-liens-de-paiement.md`](../payment/les-liens-de-paiement.md),
§2 et §3) : aucun ne passe plus par Stripe Checkout, et l'API ne lit plus
aucun `checkout.session.*`. Les lignes d'avant (canal `checkout`) sont
historiques.

Sur l'endpoint **des cartes** (`POST /payments/webhook`), les trois
événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`
et `checkout.session.expired` peuvent être décochés : s'ils arrivent encore,
ils sont rangés « hors de nos sujets » (`card_payment.unmatched`), sans effet.
La destination « lfd-api production — liens de paiement »
(`POST /payments/links/webhook`) se supprime chez Stripe : la route n'existe
plus (404), et le secret `STRIPE_LINKS_WEBHOOK_SECRET` se retire de
Cloudflare et des secrets GitHub.

## Abonner le webhook Stripe aux remboursements

> 📐 **À faire, pas fait** (2026-10-08, lot R1 de
> [`facture-carte-et-remboursements.md`](../comptabilite/facturation/facture-carte-et-remboursements.md)).
> Le code est prêt ; l'abonnement de l'endpoint de production n'a pas été posé.

Un remboursement se fait **dans le tableau de bord Stripe** ; le backend le
**constate** (table `card_payment.refund` depuis le plan M2, lot P1 —
`order_refund` avant —, règlement `refunded` au total, journal).
Comme pour les liens libres, un événement non abonné ne produit **aucune
erreur** : la commande reste « payée » alors que l'argent est rendu.

Le geste, dans le tableau de bord Stripe (Développeurs → Webhooks), sur
l'endpoint **déjà branché** sur `POST /payments/webhook` — jamais un second
(il aurait son propre secret, et chacun de ses appels serait refusé en `400`).

Ajouter ces **trois** événements à ceux déjà cochés :

| Événement        | Ce qu'il fait chez nous                                                  |
| ---------------- | ------------------------------------------------------------------------ |
| `refund.created` | note le remboursement (souvent `pending`, parfois déjà réussi)           |
| `refund.updated` | change son statut : réussi, annulé, action requise                       |
| `refund.failed`  | un remboursement échoue — s'il était réussi, la commande redevient payée |

⚠️ **Ne pas compter sur `charge.refunded`** : depuis l'API Stripe 2022-11-15,
il ne porte plus la liste des remboursements, et le backend l'ignore.

**Vérifier** (mode test) : payer une commande par carte de test, la
rembourser en partie depuis Stripe, puis ouvrir sa fiche au back-office — la
carte « Remboursements » montre le montant, « Remboursé ». Rembourser le reste :
le règlement passe « Remboursée ». Dans Stripe, l'onglet de l'endpoint montre
les livraisons en `200`. **Un `200` répond aussi à un refus** (devise autre que
l'euro, cumul au-delà du total) : il se lit alors à la cloche du back-office et
au journal (« … n'a pas été noté »), jamais en erreur chez Stripe — un réessai
ne le rendrait pas plus vrai. Un remboursement sur un paiement qu'aucune
commande ne porte (un lien libre) sonne aussi la cloche, sans rien écrire.

## Déployer P1 (boutique fermée) — le remboursement passe au bloc `card-payment`

> Doc [`payment/le-bloc-payment.md`](../payment/le-bloc-payment.md),
> §5.2 (la condition de déploiement, décidée par Hugo le 2026-11-10 :
> pré-release, **boutique fermée**, sans fenêtre de bascule). Écrit au lot
> P1.c (2026-11-10). **Irréversible** : les migrations
> `20261110010100_le_remboursement_par_carte`,
> `20261110010200_la_copie_des_remboursements` et
> `20261110020000_les_anciennes_tables_du_remboursement_sans_lecteur`
> tournent AVANT la bascule de l'image (`deploy_lfd_api.yml` : migrer,
> déployer le Worker, attendre que l'image neuve serve). Ce que l'ancienne
> image écrirait dans les anciennes tables pendant cette minute serait perdu :
> les points 1 à 4 rendent cette minute **vide**.
>
> ⚠️ Au lancement commercial, une bascule de ce genre redemanderait une
> fenêtre (relais, rattrapage) : ces gestes-ci ne valent que boutique fermée.

Toutes les requêtes sont en **lecture seule**, sur la base de production,
colonnes relues dans `prisma/schema/public/order-refund.prisma`,
`prisma/schema/public/settings.prisma`, `prisma/schema/platform.prisma` et
`prisma/schema/payment/card.prisma` (relues le 2026-11-10 sous son ancien nom).

**1. Boutique fermée, aucun geste sur une commande carte.** Fermer la
commande aux deux clientèles (Réglages → ouverture de la boutique,
`/admin/order-opening`), puis vérifier :

```sql
SELECT orders_open_to_b2b, orders_open_to_b2c
FROM public.order_opening_settings WHERE key = 'orders';
-- attendu : une ligne, false / false (ligne ABSENTE = ouverte aux deux)

SELECT count(*) FROM public.order_opening_exemptions WHERE withdrawn_at IS NULL;
-- attendu : 0 (aucune exemption d'ouverture active)
```

Fermer la boutique ne gèle que la passation : une commande déjà passée
s'annule boutique fermée. Donc, **du début de la condition à la
réouverture** (dix minutes, deux personnes au plus, qui le savent) : aucune
annulation, aucun « Relancer », aucun « rendu autrement » au back-office,
et **aucun remboursement dans le tableau de bord Stripe**.

**2. Zéro paiement en attente.** Un webhook tardif irait à l'une ou l'autre
image ; par l'ancienne, `refund-paid-after-cancellation` écrirait l'ancienne
table après la copie.

```sql
SELECT count(*) FROM card_payment.payment WHERE state = 'pending';
-- attendu : 0 — sinon attendre, ou fermer l'intention, puis relire
```

**3. Zéro remboursement en vol.** L'ancienne demande n'a pas de colonne
d'état : il se calcule comme le faisait le code (`refundRequestStateOf`) —
bail qui court, `re_…` posé sans ligne terminale au carnet, ou `re_…` nul
avec une échéance et un reste à rendre.

```sql
SELECT q.order_id,
       q.claimed_until > now()                                   AS bail_en_cours,
       q.stripe_refund_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.order_refund r
         WHERE r.stripe_refund_id = q.stripe_refund_id
           AND r.status IN ('succeeded', 'failed', 'canceled'))   AS emis_sans_issue,
       q.stripe_refund_id IS NULL AND q.next_attempt_at IS NOT NULL
         AND o.total_cents - COALESCE((
           SELECT sum(r.amount_cents) FROM public.order_refund r
           WHERE r.order_id = q.order_id AND r.status = 'succeeded'), 0) > 0
                                                                  AS a_emettre
FROM public.order_refund_request q
JOIN public.orders o ON o.id = q.order_id
WHERE q.claimed_until > now()
   OR (q.stripe_refund_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.order_refund r
         WHERE r.stripe_refund_id = q.stripe_refund_id
           AND r.status IN ('succeeded', 'failed', 'canceled')))
   OR (q.stripe_refund_id IS NULL AND q.next_attempt_at IS NOT NULL
       AND o.total_cents - COALESCE((
         SELECT sum(r.amount_cents) FROM public.order_refund r
         WHERE r.order_id = q.order_id AND r.status = 'succeeded'), 0) > 0);
-- attendu : aucune ligne

SELECT count(*) FROM public.order_refund WHERE status IN ('pending', 'requires_action');
-- attendu : 0 — s'il en reste un, attendre qu'il finisse
```

**4. Boîte d'envoi vide** pour les cinq abonnés que P1 retire ou dont il
dépend — par leur nom de reçu, relu dans les fichiers :

```sql
SELECT d.subscriber, count(*)
FROM platform.outbox_delivery d
WHERE d.delivered_at IS NULL
  AND d.subscriber IN (
    'b2b.orders.record-refund-from-card-payment',
    'orders.reopen-refund-on-reversal',
    'orders.ring-refund-failed',
    'accounting.reconcile-refunds.on-refund',
    'orders.refund-paid-after-cancellation')
GROUP BY 1;
-- attendu : aucune ligne
```

`orders.refund-paid-after-cancellation` y est parce que son effet écrivait
`order_refund_request` : une livraison remise pendant la minute écrirait
l'ancienne table après la copie.

**5. Relire les comptes du §13 bis le jour même** :

```sql
SELECT (SELECT count(*) FROM public.order_refund) AS refunds,
       (SELECT count(*) FROM public.order_refund_request) AS requests,
       (SELECT count(*) FROM public.order_refund_request WHERE generation > 1) AS retried,
       (SELECT count(*) FROM public.order_refund r WHERE NOT EXISTS
          (SELECT 1 FROM card_payment.payment p WHERE p.subject_id = r.order_id)) AS refunds_sans_paiement,
       (SELECT count(*) FROM public.order_refund_request q WHERE NOT EXISTS
          (SELECT 1 FROM card_payment.payment p WHERE p.subject_id = q.order_id)) AS requests_sans_paiement;
-- attendu : refunds_sans_paiement = 0 ET requests_sans_paiement = 0
-- (sinon la copie échoue sur `payment_id` non nul) ; lu le 2026-11-10 : 1 / 1 / 0 / 0 / 0
```

**6. Déployer** — l'API (les trois migrations, puis l'image) et le
back-office du même lot (P1.d) : entre les deux workflows, le bandeau d'une
annulée est cassé quelques minutes, boutique fermée — accepté (§5.3).

**7. Contrôler**, puis reprendre le point 4 **à nouveau** maintenant que
l'image neuve sert :

```sql
SELECT (SELECT count(*) FROM card_payment.refund)          AS nouveaux_remboursements,
       (SELECT count(*) FROM public.order_refund)          AS anciens_remboursements,
       (SELECT count(*) FROM card_payment.refund_request)  AS nouvelles_demandes,
       (SELECT count(*) FROM public.order_refund_request)  AS anciennes_demandes,
       (SELECT COALESCE(sum(amount_cents), 0) FROM card_payment.refund
          WHERE status = 'succeeded')                      AS nouveau_rendu,
       (SELECT COALESCE(sum(amount_cents), 0) FROM public.order_refund
          WHERE status = 'succeeded')                      AS ancien_rendu,
       (SELECT count(*) FROM public.refund_credit)         AS rapprochements,
       (SELECT count(*) FROM public.order_refund
          WHERE credit_note_id IS NOT NULL)                AS anciens_avoirs;
-- attendu : chaque paire égale

SELECT conname FROM pg_constraint
WHERE conname IN ('order_refund_order_id_fkey', 'order_refund_credit_note_id_fkey',
                  'order_refund_request_order_id_fkey');
-- attendu : aucune ligne (les clés sont retirées, les tables restent)
```

**Si ça diverge** : la boutique reste fermée, on lit les deux tables ligne à
ligne (rapprochées par `id`), et la correction est un `INSERT` écrit à la
main dans les nouvelles tables — **jamais un retour arrière** : les anciennes
sont restées intactes, elles font foi jusqu'à P2. **Si le point 4 « après »
trouve une livraison** : elle finit en lettre morte, visible (l'abonné
n'existe plus) ; la lire, et appliquer son contenu à la main dans les
nouvelles tables (un `INSERT` écrit, boutique encore fermée).

**8. Accorder `card_payments` au rôle admin, à l'écran**
(`/admin/staff-roles`) : une ressource neuve n'est accordée à personne en
production (la graine `ROLE_GRANTS` ne vaut que pour une base vierge) ; sans
ça, « Relancer » et « rendu autrement » répondent `403`.

**9. Rouvrir la boutique** (`/admin/order-opening`), puis relire la
requête du point 1.

## Déployer le vocabulaire du paiement (lot V, `20261122110000_le_vocabulaire_du_paiement`)

> Doc [`payment/les-liens-de-paiement.md`](../payment/les-liens-de-paiement.md),
> § 7. Le schéma `card_payment` devient `payment`, ses tables
> `payment`, `refund`, `refund_request` et `takeover` deviennent
> `card_payment`, `card_refund`, `card_refund_request` et `card_takeover`
> (`pay_link` garde son nom). **Uniquement des renommages** : aucune ligne
> n'est copiée ni réécrite.

**Quand** : sur un « pousse main » de Hugo, un jour sans service ouvert, la
boutique au calme. La migration passe avant que l'image neuve serve (une à
deux minutes) : pendant ce temps, l'ancienne image cherche `card_payment` —
un paiement ou un remboursement par carte échoue, un webhook de Stripe reçoit
une erreur et sera rejoué. Un remboursement parti chez Stripe dont l'écriture
échoue est **retardé, pas perdu** : la clé d'idempotence
(`<demande>:<génération>:<tour>`) ne bouge pas sur un échec, le balayage
suivant rend le même remboursement.

**Avant de pousser, constater** (lecture seule, sur la production) :

```sql
-- V n'est pas encore passée, P1 des liens l'est :
SELECT migration_name, finished_at FROM _prisma_migrations
 WHERE migration_name IN ('20261122100000_les_liens_vers_un_sujet',
                          '20261122110000_le_vocabulaire_du_paiement');
-- attendu : une seule ligne, 20261122100000, finished_at posé

SELECT nspname FROM pg_namespace WHERE nspname IN ('card_payment', 'payment');
-- attendu : card_payment seulement

-- Rien en vol : ni paiement en attente, ni demande sous bail.
SELECT (SELECT count(*) FROM card_payment.payment WHERE state = 'pending') AS paiements_en_attente,
       (SELECT count(*) FROM card_payment.refund_request
         WHERE state = 'to_issue' AND claimed_until > now())               AS demandes_sous_bail,
       (SELECT count(*) FROM card_payment.refund
         WHERE status IN ('pending', 'requires_action'))                   AS remboursements_en_vol;
-- attendu : 0 / 0 / 0 — sinon attendre, puis relire
```

**Après le déploiement, vérifier** :

```sql
SELECT table_name FROM information_schema.tables
 WHERE table_schema = 'payment' ORDER BY 1;
-- attendu : card_payment, card_refund, card_refund_request, card_takeover, pay_link

-- Aucune demande restée réclamée sans écriture : un bail échu sans `re_…`
-- est une demande que l'ancienne image a prise pendant la minute et qui n'a
-- rien écrit. Le balayage suivant la reprend ; la relire après lui.
SELECT id, state, generation, round, attempts, claimed_until, last_failure
  FROM payment.card_refund_request
 WHERE state = 'to_issue' AND claim_token IS NOT NULL
   AND claimed_until < now() AND provider_ref IS NULL;
-- attendu : aucune ligne
```

Puis, de bout en bout : **un paiement** par carte (une commande payée à la
boutique, qui passe `paid` dans `payment.card_payment`), et **un
remboursement** (l'annulation de cette commande, qui écrit
`payment.card_refund_request` puis `payment.card_refund` en `succeeded`).
En dev, la purge du scénario passe sous `SET LOCAL payment.purge = 'on'`.

**Retour arrière** : avec l'image d'avant,
`psql -1 -v ON_ERROR_STOP=1 -f apps/lfd-api/prisma/rollback/20261122110000_le_vocabulaire_du_paiement.sql` —
les mêmes renommages à l'envers, le CHECK des comptes reposé sous son nom
d'avant (`payment_account_known`), les six fonctions remises à leur texte
d'avant, et la ligne `20261122110000_le_vocabulaire_du_paiement` retirée de
`_prisma_migrations` (sans quoi `migrate deploy` la croirait appliquée). Joué
sur une base jetable le 2026-11-22 : le catalogue du schéma est identique à
celui d'avant V, puis `migrate deploy` réapplique V. Pas de perte : rien n'est
copié.

## Déployer le virement reçu dans `payment` (lot D1, `20261122180000_le_virement_recu_dans_payment`)

> Doc [`payment/le-bloc-payment.md`](../payment/le-bloc-payment.md).
> `public.received_bank_transfer` devient `payment.transfer_received`,
> `public.received_bank_transfer_invoice` devient `payment.transfer_allocation`
> (une colonne `subject_type`, `invoice` seul admis). **Renommages, aucune
> copie** ; les trois clés étrangères entre la facturation et le bloc sont
> retirées (décidé par Hugo le 2026-11-22), `order_collection.bank_transfer_id`
> reste avec son CHECK.

**Quand** : sur un « pousse main » de Hugo. **Ne pas saisir de virement
pendant le déploiement.** La migration passe avant que l'image neuve serve
(une à deux minutes) : pendant ce temps, l'ancienne image ne trouve plus
`public.received_bank_transfer`, et ces routes rendent **500** :

- `POST admin/accounting/legal-entities/:id/bank-transfers` (« Virement reçu ») ;
- `GET admin/accounting/legal-entities/:id/bank-transfers/preview` (l'aperçu
  de l'écart) ;
- `GET admin/accounting/transfer-invoices/unpaid` (les virements en retard,
  et la carte « Factures à régler » de la fiche client) ;
- les vues de facture qui lisent le jour de règlement : `GET
admin/accounting/invoices/:invoiceId`, et dans l'espace client « Mes
  factures » (`GET companies/:companyId/invoices`) et
  `GET companies/:companyId/invoices/:invoiceId`.

Rien n'est perdu : une saisie refusée n'a rien écrit (une transaction), et
se refait après le déploiement.

**Avant de pousser, constater** (lecture seule, sur la production) :

```sql
SELECT count(*) FROM public.received_bank_transfer;
SELECT count(*) FROM public.received_bank_transfer_invoice;
-- noter les deux comptes (0 et 0 le 2026-11-22)
```

**Après le déploiement, vérifier** :

```sql
SELECT count(*) FROM payment.transfer_received;
SELECT count(*) FROM payment.transfer_allocation;
-- attendu : les deux comptes d'avant
SELECT conname FROM pg_constraint
 WHERE conname IN ('order_collection_bank_transfer_id_fkey',
                   'received_bank_transfer_legal_entity_id_fkey',
                   'received_bank_transfer_invoice_invoice_id_fkey');
-- attendu : aucune ligne
```

Puis une facture réglée par virement (s'il y en a) s'affiche toujours
« Réglée par virement le … », et la nuit suivante le contrôle
`admin/accounting/bank-transfers/consistency` ne sonne pas (aucune cloche
« Virement reçu incohérent »). Une cloche de ce nom n'est **jamais** à
corriger à la main sans avoir comparé le relevé, la facture et ses bons.

**Retour arrière** : avec l'image d'avant, jouer d'abord les quatre requêtes
d'orphelins en tête de
`apps/lfd-api/prisma/rollback/20261122180000_le_virement_recu_dans_payment.sql`
(aucune ligne attendue : une ligne arrête le retour arrière), puis
`psql -1 -v ON_ERROR_STOP=1 -f` ce même fichier — les renommages à l'envers,
les trois clés reposées, l'ajout seul rendu à
`public.received_bank_transfer_append_only`, et la ligne de la migration
retirée de `_prisma_migrations`. Joué sur une base jetable le 2026-11-22 :
le schéma revenu est identique à celui d'avant D1, puis `migrate deploy`
réapplique D1.

## Le webhook de la vitrine — mise en service, abonné en échec, rotation de clé

> Bâti le 2026-10-18 (lot W,
> [`vitrine.md`](../webhooks/vitrine.md)). Écran :
> Admin › **Webhook vitrine** (`/admin/webhook-vitrine`, rangé là le 2026-10-19 ;
> l'ancienne adresse `/webhook-vitrine` redirige), sous le droit
> `lfd_webhooks` (« Webhooks »), qui remplace `shop_vitrine` depuis le
> 2026-10-19 (Hugo).

**Après le déploiement : accorder `lfd_webhooks`.** La migration
`20261019120000_le_droit_des_webhooks` ajoute la ressource **sans l'accorder à
personne** (`lint:no-role-grants-in-migrations`), et ne recopie pas les accords
de `shop_vitrine` : tant que rien n'est fait, l'entrée n'apparaît chez personne
et `/admin/vitrine/*` répond 403, administrateur compris. Le geste :
`/admin/staff-roles`, rôle « Administrateur » — et tout rôle ou dérogation qui
portait « Webhook de la vitrine (retiré) » — ressource « Webhooks » → même
niveau. `shop_vitrine` n'ouvre plus rien ; sa ligne peut être retirée au même
moment.

**Déclarer l'agence** : « Nouvel abonné », son adresse `https://…` (sans `?`
ni `#` : refusée à la saisie), ses cases. Le **secret de signature** et la
**clé de lecture** ne s'affichent qu'à ce moment : les lui transmettre par un
canal sûr. Puis « Envoyer un test » : le journal des envois dit « Livré » si
l'agence a répondu 2xx. Sans abonné allumé, le balayage du cron (`*/5`,
`POST /admin/vitrine/sweep`) ne calcule rien.

**Un abonné « En échec »** : une notification a épuisé ses dix essais (de
30 s à 6 h, la politique de l'outbox). Plus rien ne lui part, et rien ne se
perd : le balayage continue de ne rien comparer pour lui. Le journal des envois
dit pourquoi (`HTTP 503`, « injoignable », « envoi refusé : … désigne une
adresse de réseau privé »). Quand l'agence répond à nouveau : **« Tout
renvoyer »** — l'échec est levé et le prochain passage (cinq minutes au plus)
annonce TOUT comme changé, en une notification. « Rallumer » seul ne lève pas
l'échec.

**🔴 Tourner `FIELD_ENCRYPTION_KEY` rend illisibles les secrets de signature
des abonnés** (scellés sous cette clé, comme les IBAN). Les envois échouent
alors avec « secret de signature illisible (la clé de chiffrement a changé) »,
puis l'abonné passe en échec. Le geste, juste après la rotation, pour CHAQUE
abonné : « Régénérer le secret et la clé », transmettre les neufs à l'agence,
puis « Tout renvoyer » s'il est passé en échec. La clé de lecture, elle, est
hachée et ne dépend pas de la clé de chiffrement — mais la régénération la
remplace aussi : l'agence doit mettre à jour les deux.

**Une annonce interrompue** (2026-10-19) : un redémarrage pendant « Notifier
les abonnés » laisse des destinataires « Pas tenté » aux dernières annonces.
Le geste : « Reprendre l'envoi » sur l'annonce — il n'écrit qu'à eux, sous la
même clé Resend (un e-mail déjà accepté ne repart pas). Un destinataire
« Non envoyé » n'est pas repris : lui écrire par une nouvelle annonce.

**Un balayage « écarté »** dans les logs (`SweepVitrineHandler`, « le
précédent passage tient encore le bail ») : deux passages du cron se sont
chevauchés, le second n'a rien fait — c'est le bail qui joue son rôle. Répété
à chaque passage, il dit qu'un balayage dure plus de cinq minutes : le
mesurer. Un balayage tué en route libère le bail au bout de quinze minutes.

## Verrouiller les PDF des factures pour dix ans

> 📐 **À faire, pas fait** (2026-10-08, lot E3b de
> [`facture-emise.md`](../comptabilite/facturation/facture-emise.md)).
> Personne n'a encore posé la règle ; l'état du seau n'a pas été relu.

Chaque facture et chaque avoir émis ont leur PDF/A-3 Factur-X rangé dans le
seau **`customers`** (celui du port `CustomerDocumentStore`), sous
`invoices/<id de l'entité émettrice>/<numéro>.pdf`. Le code ne sait pas
supprimer dans ce seau (le verbe n'existe pas), ne réécrit jamais une clé, et
compare l'empreinte SHA-256 figée sur la pièce avant de servir le fichier.
**Ce qui manque est le verrou** : l'empreinte prouve qu'un fichier a changé,
elle ne l'empêche pas. La conservation est de dix ans (Code de commerce, de
mémoire — à confirmer par le cabinet).

Le geste, dans le tableau de bord Cloudflare (R2 → le seau `customers` de
production → Settings → **Bucket lock rules**) :

| Champ     | Valeur                                       |
| --------- | -------------------------------------------- |
| Préfixe   | `invoices/`                                  |
| Rétention | 10 ans (ou la durée que le cabinet confirme) |

⚠️ **Irréversible dans les faits** : un objet sous verrou ne se supprime ni ne
se remplace avant l'échéance, même par erreur, même par Hugo. C'est le but.
Le préfixe est `invoices/`, et rien d'autre : les bons de commande du même
seau (`orders/`) n'ont pas cette durée.

**Vérifier** : émettre une facture sur un poste de recette, puis tenter un
remplacement de l'objet par `wrangler r2 object put` sur la même clé — il doit
être refusé. Relire le PDF depuis l'écran « Comptabilité → facture » : il se
télécharge toujours.

## En dev : un `400` sur un corps pourtant valide

Le symptôme : une requête que le front envoie correctement, refusée en `400`
par un backend qui tourne. Il accuse le front ; le fautif est un **processus qui
sert un contrat périmé**.

**La cause.** Les paquets `@lfd/*` exposent leurs types depuis `src/` et leur
exécutable depuis `dist/` : le compilateur lit la source, Node lit le build.
Deux artefacts qui peuvent diverger — et deux façons de diverger :

1. **Le paquet n'était surveillé par personne.** Les lanceurs énuméraient trois
   paquets à la main (`endpoints`, `contracts`, `storage`) alors que le backend
   en consomme huit. Modifier `pim-contracts` ne reconstruisait donc **rien**,
   indéfiniment. Corrigé : les filtres utilisent le graphe de turbo
   (`--filter=lfd-api...`), qui inclut les dépendances d'une app — et se tient à
   jour tout seul quand on ajoute un paquet.
2. **Le redémarrage tombait trop tôt.** Le programme tsc du backend inclut les
   SOURCES des paquets (vérifiable : `tsc --listFiles | grep packages/`). Une
   modification de paquet faisait donc redémarrer Nest **avant** que le `dist`
   du paquet ne soit reconstruit — puis plus rien ne redémarrait. Corrigé
   d'abord par un compagnon qui touchait `src/main.ts` ; depuis le 2026-10-08,
   par `dev-toolbox/api-dev.mjs` (le `dev` de `lfd-api`), qui remplace
   `nest start --watch` : `tsc --watch` émet même en erreur de type, et Node est
   relancé 400 ms après le dernier `.js` écrit dans `apps/lfd-api/dist` ou un
   `packages/*/dist`. Le compagnon avait un trou : un paquet vu à moitié écrit
   faisait échouer la compilation de Nest, qui ne relance plus après une erreur
   — l'API restait morte sans rien dire. Le lanceur relance aussi une API
   morte seule (2 s, 5 s, 15 s, puis 30 s) et une API muette sur `/health`
   depuis 60 s ; chaque relance s'écrit en une ligne `[api-dev]`.

**Si ça se reproduit malgré tout** : redémarrer le backend suffit. Et pour
confirmer que c'est bien ça plutôt qu'un vrai refus de validation, comparer la
date du `dist` du paquet à celle du démarrage du processus.

## Lire les journaux de l'application

Cloudflare **ne remonte pas** la sortie d'un container : l'API `Container`
n'expose que la fin du process, et l'observabilité du Worker ne capte que le
Worker. Le chaînon n'existe pas — ce n'était pas un réglage manqué.

L'application garde donc elle-même ses **300 dernières lignes** d'erreur et
d'alerte, et les rend :

```bash
curl -s "https://<api>/admin/ops/logs?limit=50" -H "x-lfc-recompute-token: <jeton>"
```

Le jeton étant en écriture seule dans GitHub, le chemin normal est le workflow
**`ops_logs`** (Actions → Run workflow), qui imprime un tableau lisible.

⚠️ Tampon **vivant** : borné, perdu au redémarrage, propre à l'instance qui
répond. Il dit ce qui vient de se passer, pas ce qui s'est passé cette nuit —
la conservation durable suppose une table, une rétention et une politique de
données, et reste à faire.

## Enquêter sur qui appelle quoi

La journalisation est **active en permanence** (`"observability": { "enabled":
true }` dans `wrangler.jsonc`). Elle ne l'était pas jusqu'au 2026-08-16, et le
prix s'est payé d'un coup : un `500` sur l'ouverture d'un accès a demandé une
demi-heure d'enquête à travers Cloudflare, Resend et Auth0, alors que la cause
exacte était écrite à chaque tentative dans un journal que rien ne captait. Le
bulletin de démarrage, lui, parlait dans le vide depuis trois jours.

Lire dans Cloudflare → Workers → Observability, ou `wrangler tail`. Le coût est
facturé au volume ; si un jour il pèse, la réponse est
`head_sampling_rate`, **pas** l'extinction : on peut se passer d'un
échantillon, pas de la vue.

## Avant de promouvoir le retrait de l'ancien canal (2026-10-16)

Deux migrations partent ensemble : `20261016200000_le_canal_retire_sans_son_nom`
(renomme les clés des faits des points de vente, renomme le canal des
publications de révision, supprime le suffixe de handle et la colonne de
projection de l'ancien canal de `pim.sales_context`), puis
`20261016210000_le_canal_retire_efface` (retire ces clés des faits, supprime
les modifications qui ne portaient qu'elles, et les publications de l'ancien
canal). Ordre de Hugo, 2026-10-16.

🔴 **Irréversible.** Les clés retirées, les faits supprimés et les deux
colonnes n'ont aucune copie. Faire une sauvegarde juste avant.

**La mesure d'avant est faite** (Hugo, 2026-10-16, lecture seule sur la
production) : 0 fait à nettoyer, 0 publication de l'ancien canal, 1 point de
vente avec un suffixe et « projeté ». Les chiffres sont gardés dans
[`pim/retrait-de-l-ancien-canal.md`](../pim/retrait-de-l-ancien-canal.md).

**La fenêtre** : la migration passe avant le `wrangler deploy`
(`deploy_lfd_api.yml`). Pendant ces secondes, l'ancien code peut lire une
colonne disparue (500 sur l'écran des points de vente). Accepté en
pré-release ; ça se résorbe avec le déploiement. (La « dernière publication »
que citait ici une phrase n'est plus affichée nulle part depuis le
2026-10-17 : le repère est retiré.)

**Après** : ouvrir un point de vente existant au back-office, l'enregistrer,
puis ouvrir son historique — il doit se lire sans fait brut.

## Une remise ne se défait pas — même à la main (depuis le 2026-10-24)

Depuis la migration `20261024150000_la_reception_suit_la_remise`, la base
refuse de revenir sur une remise : `received_on` est figé une fois posé
(déclencheur `orders_received_on_frozen`), et deux CHECK tiennent « remise ⇒
date » et « date ⇒ remise ». Remettre `handed_over_at` à `NULL` est donc
refusé, avec ou sans la date. C'est voulu (décision Q4 de
[`date-de-reception.md`](../commandes/la-commande/date-de-reception.md)) : la
date de réception entre dans la facture.

Une remise constatée par erreur ne se corrige pas en base. La lever
demanderait de retirer une contrainte en production : ne pas le faire sans
décision de Hugo, prise sur le cas précis.

**Lettres mortes laissées en place, décision de Hugo (2026-10-24)** :
l'abonné `accounting.record-delivery-day.on-handover` est retiré par le même
lot. Ses livraisons encore en attente, et celles créées par l'ancienne image
entre `migrate deploy` et la bascule, finissent en lettres mortes (« n'est
plus inscrit »). Elles ne portent rien de perdu : la remise pose déjà la date.
Elles restent visibles dans `GET /admin/outbox/dead-letters` ; ne pas les
rejouer, le rejeu échoue de la même façon.

## Le bon de livraison suit la commande (lot E2, depuis le 2026-10-24)

Doc d'état [`commandes/bon-de-livraison.md`](../commandes/bon-de-livraison.md) (plan E2 retiré,
§ 8.4). La migration `20261024210000` n'écrit **aucune donnée** ; le rattrapage
est fait par le réconciliateur, dans le code.

**Avant le merge vers `main`** — lecture seule, en production :

```sql
SELECT
  (SELECT count(*) FROM public.orders WHERE status IN ('in_production','draft'))            AS statuts_morts,
  (SELECT count(*) FROM public.orders WHERE status = 'fulfilled' AND handed_over_at IS NULL) AS remises_sans_instant,
  (SELECT count(*) FROM public.orders WHERE order_number NOT LIKE 'ORD-_%')                 AS numeros_atypiques,
  (SELECT count(*) FROM public.orders o WHERE o.status IN ('confirmed','ready','fulfilled')
     AND NOT EXISTS (SELECT 1 FROM public.order_lines l WHERE l.order_id = o.id))            AS sans_ligne,
  (SELECT count(*) FROM public.orders o WHERE o.status IN ('confirmed','ready','fulfilled')
     AND EXISTS (SELECT 1 FROM public.delivery_note n WHERE n.order_id = o.id)
     AND NOT EXISTS (SELECT 1 FROM public.delivery_note n WHERE n.order_id = o.id AND n.status <> 'voided'))
                                                                                             AS bl_annule_seul,
  (SELECT count(*) FROM public.orders o JOIN public.delivery_note n ON n.order_id = o.id
     WHERE o.status IN ('ready','fulfilled') AND n.status = 'planned')                       AS bl_prevu_en_retard;
```

Les quatre premiers et `bl_annule_seul` doivent rendre 0 ; sinon, ces commandes
seront **comptées** par le réconciliateur, jamais réparées — à reprendre à la
main. `sans_ligne` dit combien de commandes restent sans BL, à juste titre ;
`bl_prevu_en_retard`, combien le premier passage avancera.

**Après le déploiement** — lancer le réconciliateur à la main, puis lire son
compte rendu :

```bash
curl -X POST https://<api>/admin/delivery-notes/reconcile -H "Authorization: Bearer <jeton staff>"
```

Droit : `ops_health:write` (celui du rejeu des messages morts). Le compte rendu
porte `created`, `advanced`, `voided`, `failed`, la liste `unrepaired`
(commande, numéro, cause) et `complete`. `complete: false` = le plafond d'un
passage (100 réparations) est atteint : relancer jusqu'à `true`. `failed > 0`
se lit dans les journaux (`ReconcileDeliveryNotesHandler`). Ensuite, le Worker
le repasse **toutes les heures** (`admin/delivery-notes/sweep`).

## Après avoir déployé le départ incomplet (E6) : accorder `b2b_orders_shortfall`

La ressource `b2b_orders_shortfall` (« Décider d'un départ incomplet ») n'est
accordée à personne par migration (`lint:no-role-grants-in-migrations`).
**Avant le premier manque signalé au colisage**, l'accorder à l'écran
(`/admin/staff-roles`) aux commerciaux et aux superviseurs : sinon une
commande « décision attendue » n'a personne pour la prendre.

## Avant de déployer le format du numéro de commande (2026-10-25)

La migration `20261025120000_le_numero_de_commande_a_son_format` pose un CHECK
sur `orders.order_number`. Elle **échoue** (et bloque les déploiements
suivants jusqu'à `migrate resolve --rolled-back`) si une seule ligne ne
respecte pas le motif. Avant de promouvoir, en lecture seule :

```sql
SELECT count(*) AS refuses, min(order_number), max(order_number)
FROM public.orders
WHERE order_number !~ '^ORD-([1-9][0-9]*|[A-Z0-9]{8}-[A-Z0-9]{4})$';
```

Il faut **0**. Le comptage `LIKE 'ORD-_%'` ne suffit pas : il accepte des
numéros que le motif refuse. Retour arrière : `ALTER TABLE "public"."orders"
DROP CONSTRAINT "orders_order_number_format";` (sans perte).

## Avant de déployer E6c2 — la facture lit les montants facturables (2026-10-25)

Doc d'état [`commandes/bon-de-livraison.md`](../commandes/bon-de-livraison.md) (plan E6c2 retiré,
§ 2 et § 4). **Irréversible à la première facture émise** sur ces montants : une
facture fausse ne se corrige plus que par un avoir. E6c2 part **seul**, après
E6b + E6c1, et seulement si les quatre requêtes ci-dessous rendent **0** en
production, en lecture seule :

```sql
-- 1. Toute commande remise est soldée (le rapprochement horaire a posé l'ombre).
SELECT count(*) AS remises_sans_solde
FROM public.orders
WHERE status <> 'cancelled' AND received_on IS NOT NULL AND billable_total_cents IS NULL;

-- 2. Zéro écart : une commande sans décision porte la recopie EXACTE de ses totaux.
SELECT count(*) AS ecarts_recopie
FROM public.orders o
WHERE o.billable_total_cents IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.order_shortfall_decision d WHERE d.order_id = o.id)
  AND (o.billable_subtotal_cents          IS DISTINCT FROM o.subtotal_cents
    OR o.billable_discount_cents          IS DISTINCT FROM o.discount_cents
    OR o.billable_voucher_discount_cents  IS DISTINCT FROM o.voucher_discount_cents
    OR o.billable_delivery_fee_cents      IS DISTINCT FROM o.delivery_fee_cents
    OR o.billable_late_fee_cents          IS DISTINCT FROM o.late_fee_cents
    OR o.billable_vat_cents               IS DISTINCT FROM o.vat_cents
    OR o.billable_vat_shares              IS DISTINCT FROM o.vat_shares
    OR o.billable_total_cents             IS DISTINCT FROM o.total_cents);

-- 3. Rien ne change de mois : sans décision, le jour du solde EST le jour de réception.
SELECT count(*) AS soldes_hors_reception
FROM public.orders o
WHERE o.billable_total_cents IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.order_shortfall_decision d WHERE d.order_id = o.id)
  AND o.settled_on IS DISTINCT FROM o.received_on;

-- 4. Chaque ligne d'encaissement ouverte (`due`, `excluded`) vaut ce que la commande doit.
SELECT count(*) AS encaissements_decales
FROM public.order_collection oc
JOIN public.orders o ON o.id = oc.order_id
WHERE oc.state IN ('due', 'excluded') AND o.billable_total_cents IS NOT NULL
  AND oc.amount_cents <> o.billable_total_cents;
```

Un départ incomplet (une ligne dans `order_shortfall_decision`) n'entre pas
dans 2 et 3 : ses montants sont la somme de ses BL remis, et le rapprochement
les contrôle lui-même (compte rendu, `billing.gaps`). Si 1 n'est pas nul :
lancer le rapprochement (`POST /admin/delivery-notes/reconcile`, section
ci-dessus) jusqu'à `complete: true`, puis relire. Si 2, 3 ou 4 ne sont pas
nuls : **ne pas promouvoir**, remonter les commandes à l'équipe technique.

**Après le déploiement**, le déclencheur `orders_billable_frozen` refuse toute
réécriture des montants facturables d'une commande engagée (facture, relevé,
encaissement ni `due` ni `excluded`) ; le rapprochement ne la corrige plus et la
nomme « engagée » dans son compte rendu. Retour arrière du déclencheur, sans
perte : `DROP TRIGGER orders_billable_frozen ON public.orders;` — mais **le code
ne revient pas en arrière** une fois une facture émise sur ces montants.

## Remettre la production à blanc — délibérément SANS outil

Fait une fois, le **2026-08-16**, pour vider les données de test avant
l'ouverture commerciale. Un script dédié avait été écrit puis **supprimé le jour
même** : une commande qui vide la production en une ligne est un danger
permanent pour un gain d'une fois par an. Son histoire reste dans git
(prisma/wipe-business-data.ts, commits du 16/08, retiré par `c6de2e91`) si le
besoin revient.

Ce qu'il faut savoir si le cas se représente, et qui a coûté du temps :

- **Une URL `prisma+postgres://` est une passerelle HTTP (Accelerate)** ;
  l'adaptateur `pg` ne sait pas lui parler. Depuis le 2026-09-22, `AppConfig`
  la refuse au démarrage (cf. [`base-de-production.md`](base-de-production.md)).
- **La console Prisma n'a pas d'éditeur SQL** — `Queries` est du monitoring,
  `Studio` un navigateur ligne à ligne. Passer par `psql` avec la chaîne relue
  dans `Connection strings`.
- **Un `TRUNCATE` en une seule instruction** se moque de l'ordre des clés
  étrangères, à condition que l'ensemble des tables soit complet ; sinon
  Postgres refuse en nommant la manquante — un échec sûr, rien n'est supprimé.
- **Les sauvegardes automatiques** (menu `Backups`) couvrent trois jours sur le
  plan actuel. Restaurer vers une base neuve avant l'opération donne une archive
  figée que la rétention n'effacera pas.
- **Auth0 n'est pas concerné** : les identités survivent à la base, et une
  connexion réussie mène alors à un compte inconnu du backend.

## Savoir où tourne un container

```bash
cd apps/lfd-api
npx wrangler containers list        # id de l'application
npx wrangler containers instances <id>   # emplacement RÉEL (ex. lhr20)
npx wrangler containers info <id>        # relit les `constraints` côté serveur
```

La latence seule ne prouve rien : c'est `instances` qui donne l'emplacement.

## Les clés de la billetterie de Folie Event

**Rien à poser.** Le serveur crée les deux clés (le QR des billets, les liens envoyés par
e-mail) à son premier démarrage, et les range dans `folie_event.ticketing_key`, scellées sous
`FIELD_ENCRYPTION_KEY`. Le détail :
[`plan-cles-des-billets.md`](../folie-event/plan-cles-des-billets.md).

**Si la billetterie répond 503** (« Les clés de la billetterie sont momentanément
indisponibles »), le reste de l'API fonctionne. Chercher dans le journal :

| Ce que dit le journal                                | Ce qui se passe, et le geste                                                                                                                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « n'ont pas pu être relues »                         | la base n'a pas répondu ; chaque requête réessaie, et le balayage toutes les cinq minutes. Rien à faire sur les clés                                                                        |
| « ne s'ouvre pas (FIELD_ENCRYPTION_KEY…) »           | la clé du coffre n'est plus celle qui a scellé. **Remettre la bonne valeur** : tout resert, liens et QR compris. Les coordonnées bancaires sont illisibles aussi tant que ce n'est pas fait |
| « ne correspond pas à sa ligne : elle ne sert plus » | la ligne a été modifiée à la main dans la base. Chercher qui l'a écrite                                                                                                                     |

🔴 **Ne jamais effacer une ligne de cette table pour « débloquer »** : le serveur créerait une clé
neuve, et tous les QR ou tous les liens déjà envoyés cesseraient de marcher.

**Changer ou retirer une clé** se fait à l'écran : Folie Events › Clés des billets, avec le droit
`folie_event_keys`.

| Cas                                     | Geste                                                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Par précaution                          | **Changer la clé.** Rien ne casse. Celle du QR sert 48 heures plus tard, celle des liens aussitôt                                                                   |
| Une clé a été volée, ou vue             | **Retirer la clé**, puis renvoyer les billets ou les liens qu'elle a signés, ceux des dernières 24 heures compris : des e-mails en route portent encore l'ancien QR |
| « Enregistré, pas encore appliqué »     | **Recommencer.** La base porte le geste, mais ce serveur se sert encore de l'ancienne clé ; il la relit de lui-même toutes les cinq minutes                         |
| La clé du coffre est perdue pour de bon | **Créer une clé neuve**, dans l'alerte de l'écran. Les QR déjà envoyés se vérifient toujours ; les liens sont à renvoyer                                            |

**Retirer pendant une soirée** : les téléphones connectés l'apprennent à leur prochaine lecture,
toutes les 30 secondes environ ; ils affichent alors « Billet à faire renvoyer », et la personne se
retrouve par son nom. Un téléphone sans réseau accepte l'ancienne clé jusqu'à son retour. Les
personnes déjà entrées restent comptées.

🔴 **Ne pas retirer une clé pendant un déploiement** : l'instance qui s'éteint peut encore s'en servir.

## Symptômes fréquents

| Ce qu'on voit                                                                           | Cause probable                                                                                                                                                              |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `500 Container suddenly disconnected` juste après un déploiement                        | démarrage à froid — réessayer                                                                                                                                               |
| `502 upstream injoignable` par la passerelle                                            | idem, ou binding absent                                                                                                                                                     |
| `503 backend non relié`                                                                 | service binding non déclaré — erreur de configuration                                                                                                                       |
| CI rouge sur MinIO / Docker Hub                                                         | aléa externe — relancer                                                                                                                                                     |
| Déploiement vert, panne à la 1ʳᵉ requête                                                | connexion Prisma paresseuse : le boot ne teste rien                                                                                                                         |
| Le container ne démarre pas, « DATABASE_LFD_URL ne pointe pas vers un Postgres direct » | le secret relayé est une URL Accelerate ou mal formée — cf. [`base-de-production.md`](base-de-production.md)                                                                |
| `persistence.database_unavailable` en rafale, sans panne franche                        | pool `pg` saturé — `P2037` (le pooler refuse), ou 5 s sans connexion libre dans l'instance ; ce que le pooler distant renvoie à saturation n'a pas été éprouvé (2026-09-19) |
| Front qui appelle une vieille URL                                                       | variable changée sans redéploiement                                                                                                                                         |
