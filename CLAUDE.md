# LaFolieDouce — conventions du monorepo

> 🔴 **Ce fichier a été VIDÉ le 2026-09-06, et restauré le 2026-09-07.**
>
> Le commit `4faf6783` (« une porte sur l'unité de l'argent ») a supprimé ses
> **888 lignes** sans que son message le mentionne : un dommage collatéral, pas
> une décision. Pendant vingt-quatre heures, les règles que tout le dépôt cite —
> la hiérarchie des garde-fous, le port du temps, la matrice des frontières,
> quand `vitruve` est obligatoire — n'étaient opposables **nulle part**. Seuls
> les deux fronts avaient le leur.
>
> **Ce qui est restauré est l'état du 2026-09-03** (`fac344e9`), la dernière
> version non vide. Vérifié à la restauration : les six chemins `documentation/`
> qu'il cite existent tous, et aucun nom de fichier qu'il mentionne n'a disparu.
>
> **Ce qu'il ne sait pas**, faute d'avoir vécu ces trois jours :
>
> - le §10 annonçait **23 portes** ; il y en avait **26** au 2026-09-07, et
>   **28** depuis le 2026-09-08 (`lint:business-day`, `lint:price-pipeline`),
>   **29** depuis le 2026-09-09 (`lint:prisma-model-ownership`, qui ferme le trou
>   que le §3 nomme deux fois : « une frontière qu'on ne franchit qu'en SQL est
>   franchie quand même ») et **32** le même jour (`lint:handler-per-file`,
>   `lint:catalogue-authority`, `lint:price-door`), puis **33** avec
>   `lint:dated-decisions` : toute décision qui entre dans la résolution du prix
>   porte une fenêtre, sans quoi une lecture datée lui applique les valeurs
>   d'aujourd'hui — ce que le plancher faisait en silence. Et **34** depuis le
>   2026-09-10 avec `lint:fold-unknown-attributes` : un attribut statique inconnu
>   sur un composant fold est du HTML valide, Angular l'ignore en silence, et le
>   composant rend son défaut — ni le typecheck, ni ESLint, ni le build AOT, ni
>   les tests ne peuvent le dire, seul l'écran le peut. Vingt-et-un cas
>   corrigés ce jour-là, vingt-sept inscrits en dette décroissante. Et **35**
>   depuis le 2026-09-10 avec `lint:prisma-schema-layout` : le schéma Prisma est
>   passé d'un fichier de 4846 lignes à un dossier rangé par schéma Postgres, et
>   Prisma ne regarde pas où vit un fichier — un modèle rangé sous `pim/` qui
>   déclare `@@schema("public")` compile, `validate` est vert, la migration est
>   juste, et l'arborescence ment. Et **37** depuis le 2026-09-18 avec
>   `lint:subject-readers` — la 36ᵉ, `lint:spec-types`, était branchée depuis le
>   2026-09-12 sans que le compte suive : le `sub` d'une personne est un
>   identifiant chez un tiers, il a servi d'auteur pendant des mois, et la
>   porte tient la liste admise de ceux qui le lisent encore côté client. Et
>   **38** le même jour avec `lint:auth0-id-readers` : le même identifiant une
>   fois RANGÉ en base (`auth0_id`, `auth0_sub`, la table des `sub`) — liste
>   admise de ses lecteurs, et jamais interpolé dans un message, après un log
>   de production qui l'écrivait en clair. Et **39** depuis le 2026-09-26 avec
>   `lint:no-shelf-literals` : une table de rayons en dur a mis le catalogue pro
>   en 500 le jour où le référentiel a créé une famille qu'elle ne connaissait
>   pas ; la famille est désormais une donnée, et la porte refuse le retour des
>   noms retirés comme d'un code de rayon écrit dans le commerce. Et **40**
>   depuis le 2026-10-01 avec `lint:no-role-grants-in-migrations` : seize
>   migrations avaient accordé des droits à des rôles, contre l'écran censé
>   les régler ; après la bascule des droits par geste, une migration n'écrit
>   plus ni `staff_role_definitions` ni `staff_permission_overrides`. Et **41**
>   depuis le 2026-10-04 avec `lint:durable-cross-block` : un `@EventsHandler`
>   qui écoute un fait d'un autre bloc vit sur le bus en mémoire, et un
>   redémarrage laisse les deux blocs en désaccord sans que personne le sache ;
>   entre deux blocs, l'abonné est un `@DurableHandler`, et les abonnés qui
>   restent à basculer sont une dette comptée qui ne peut que décroître
>   (élargie le 2026-10-06 : un abonné qui écoute SON bloc mais appelle un
>   port de canal qu'un autre bloc implémente — liaison lue dans les modules —
>   traverse aussi, et compte dans la même dette). Et
>   **42** depuis le 2026-10-06 avec `lint:rgpd-staff` : chaque colonne qui
>   porte une donnée personnelle d'un membre du staff ou d'un réceptionnaire
>   est au registre `documentation/legal/rgpd-registre.json`, que le texte
>   d'information du livreur lira — une colonne absente est une donnée qu'on
>   ne lui aura pas annoncée ; les durées non décidées sont comptées. Et **43**
>   depuis le 2026-10-11 avec `lint:shop-copy-digest` : le recueil des textes de
>   la boutique (`documentation/contenu-ecommerce/textes-de-la-boutique.md`) est
>   généré depuis les dictionnaires, et un texte changé sans `pnpm tool copy:digest`
>   le fait mentir. Et **44** depuis le 2026-10-12 avec `lint:doc-orphans` :
>   aucune doc de `documentation/` qui ne soit citée par une autre — le
>   graphe d'Obsidian les montrait, la porte les tient. Et **45** depuis le
>   2026-10-16 avec `lint:former-channel-name` : le nom de l'ancien canal de
>   vente en ligne est sorti du dépôt, faits passés compris, et seules les
>   migrations appliquées le portent encore. Et **46** depuis le 2026-10-22
>   avec `lint:pdf-specimens` : tout PDF que le système produit a son exemple
>   sur la planche des documents ; ceux qui n'en ont pas encore sont une
>   dette comptée qui ne peut que décroître. Et **47** depuis le 2026-10-23
>   avec `lint:mail-copy-digest` : le manifeste des textes des e-mails
>   (`apps/lfd-api/src/mail/templates/copy/mail-copy-manifest.json` — chaque
>   texte, ses variables permises et obligatoires) est généré depuis le
>   dictionnaire, et un texte changé sans `pnpm tool mail-copy:digest` le fait
>   mentir. Et **48** le même jour avec `lint:company-role-readers` : le rôle
>   d'une personne dans une société — propre, ou hérité du principal par ses
>   sites — ne se lit que par la requête partagée `readCompanyStanding`
>   (`apps/lfd-api/src/lafoliecoffee/shared/company-standing/`) ; une dizaine de
>   lecteurs en recopiaient chacun la condition, et chaque copie oubliée
>   était une fuite entre frères. Et **49** depuis le 2026-10-26
>   avec `lint:rgaa-digest` : le suivi des corrections d'accessibilité publié
>   dans le dialogue de la boutique est tiré de la grille d'audit
>   (`documentation/accessibilite/grille-audit-rgaa.json`), et une ligne changée
>   sans `pnpm tool rgaa:digest` le fait mentir. Et **50** depuis le 2026-10-31
>   avec `lint:typical-buyer` : l'acheteur « type » de l'export de grille de
>   prix (un pro sans société, pour l'aperçu du staff) ne se fabrique que
>   dans `pricing/application/price-grid-*` — ailleurs, il publierait un prix
>   ou une promotion réservés. Et **51** depuis le 2026-11-02 avec
>   `lint:cache-control` : un middleware pose `private, no-store` (appelant
>   identifié) ou `private, no-cache` (visiteur) sur toute réponse de l'API,
>   et la porte refuse qu'une route écrive autre chose que `private` ou
>   `no-store` hors d'une liste admise, comme un cache dans la passerelle —
>   un cache partagé servirait un appelant à un autre. Et **54** depuis le
>   2026-11-04 avec `lint:container-start` : un container qui intercepte ses
>   sorties refuse de démarrer si son Worker n'exporte pas `ContainerProxy` ou
>   n'a pas `ctx.exports` — l'API coupée, que rien d'autre ne voit. Et **55**
>   le même jour avec `lint:shelf-writes` : tout fichier qui écrit un modèle
>   que le rayon lit émet `ShelfChanges` (le signal de purge du cache des
>   rayons), ou figure dans une liste admise datée — un écrivain qui l'oublie
>   laisse un rayon faux en cache sans qu'aucun test ne rougisse. Et **56**
>   depuis le 2026-11-05 avec `lint:context-keyed-readers` : un lecteur de la
>   boutique lit l'espace par la brique `client/context-keyed/`, jamais en
>   suivant `ClientWorkspace` avec une clé maison (`readFor`…) qui laissait
>   voir, le temps d'une requête, l'espace d'où l'on venait ; liste admise
>   (intercepteur, garde, bascule, menus, écritures du panier) et lecteurs
>   pas encore migrés comptés en dette décroissante. Et **57** depuis le
>   2026-11-06 avec `lint:context-version-columns` : chaque colonne d'une
>   table que l'instantané du catalogue lit est lue (dans l'`UPDATE OF` du
>   déclencheur qui fait monter `context_versions`) ou ignorée avec sa
>   raison, et le déclencheur d'une table appelle la fonction de SON
>   contexte — une colonne oubliée servirait un catalogue périmé sans le
>   dire. Et **58** et **59** le même jour (lot M2 du plan des matériaux du
>   catalogue) avec `lint:shelf-changes-after-commit` : le signal des rayons
>   ne part que par `DeferredShelfChanges` → `AfterCommit` (la file d'après
>   validation, posée aussi sur une transaction directe), jamais émis avant
>   l'écriture qu'il annonce — sans quoi un rayon recalculé sur l'état
>   d'avant serait gardé ; et `lint:catalogue-door` : tout fichier servi qui
>   lit une table de l'instantané du catalogue est le chargeur, un repli
>   qu'un adaptateur `Snapshot*` enveloppe, ou un chemin hors du devis et du
>   rayon inscrit avec sa raison. Et **60** le même jour avec
>   `lint:mail-through-block` (plan du service d'e-mails, lot S1) : un
>   e-mail s'envoie au bloc `mail` par sa porte `Mail` ; un
>   fichier hors du bloc qui injecte `MAILER` (ou `MAIL_TRANSPORT`) échoue,
>   et les 31 envoyeurs d'aujourd'hui sont une dette comptée qui ne peut que
>   décroître (lot S2). Et **61** depuis le 2026-11-06 avec
>   `lint:mail-receipt-admitted` (plan du service d'e-mails, C2 et § 21 ;
>   `lint:send-now-admitted` avant le renommage du 2026-11-06) : la porte
>   s'appelle `Mail` et s'injecte sous le nom `mail` ; `mail.send` (outbox,
>   envoyé après validation, relancé) est le geste par défaut ;
>   `mail.sendAndAwaitReceipt` (immédiat, on attend le reçu de Resend) ne
>   s'appelle hors du bloc `mail` que depuis une liste admise et datée,
>   chaque appelant avec sa raison, et une entrée qui ne l'appelle plus
>   échoue. Et **62** le même jour avec `lint:no-stale-commands` : les
>   portes ont quitté le `package.json` racine pour `lint/lint-backend.json`
>   (`pnpm gate <nom>`, `pnpm gate --list`, `pnpm lint:watch`) et les outils
>   occasionnels pour `lint/tools.json` (`pnpm tool <nom>`) ; une citation
>   d'une commande retirée échoue, avec son fichier et sa ligne. Le lanceur
>   (`lint/run.mjs`) refuse de tourner si le compte du § 10 ne dit plus la
>   liste. Et **63** le même jour avec `network-outside-transaction`
>   (`documentation/todos/todo-reseau-hors-transaction.md`) : tout adaptateur
>   qui appelle le réseau (`fetch`, Stripe, stockage, Resend, Auth0, OSRM,
>   BAN, web-push) pose la garde `assertOutsideTransaction`, qui journalise
>   (`NETWORK_IN_TRANSACTION=report`, le défaut) ou refuse (`enforce`) un
>   appel parti dans une transaction ; les exceptions sont inscrites et datées.
>   Et **64** et **65** le même jour avec `lint:intent-key-gestures` et
>   `lint:mail-key-no-pii` (revue du service d'e-mails, cas 4) : un geste du
>   staff qui envoie un e-mail porte la clé d'intention de l'écran (en-tête
>   `Idempotency-Key`, champ obligatoire de la commande, lu par le
>   contrôleur), aucune clé d'e-mail n'est tirée au hasard hors liste, et
>   aucune n'est construite avec une adresse. Et **66** le même jour avec
>   `lint:log-no-email` (cas 6) : aucun journal n'écrit une adresse e-mail —
>   un log de production est gardé hors du registre RGPD ; la personne s'y
>   désigne par son identifiant. Et **67** le même jour avec
>   `lint:mail-attachment-by-reference` (cas 7) : hors du bloc `mail`, une
>   pièce jointe ne part plus en octets (`pdfBase64`) — tout document envoyé
>   est l'exemplaire gardé, rangé au stockage et joint par `pdfStored` ; les
>   envoyeurs qui ne le font pas encore sont une dette datée. Et **68**
>   depuis le 2026-11-08 avec `lint:mail-status-honest` (plan du suivi des
>   e-mails, T4) : un champ qui dit qu'un e-mail est parti nomme son étape —
>   demandée (`mail.send`), acceptée (`mail.sendAndAwaitReceipt`), remise
>   (le suivi) — et n'est jamais tiré du réglage du mailer ni d'une simple
>   demande ; les `mailSent` / `sent` servis sont une dette comptée qui ne
>   peut que décroître. Et **69** le même jour avec
>   `lint:mail-subject-declared` (plan du sujet des e-mails, E1) : hors du
>   bloc `mail`, un fichier qui injecte la porte `Mail` passe à chaque
>   `send` / `sendAndAwaitReceipt` un littéral qui porte `subjects` — ni
>   objet étalé, ni variable ; les envoyeurs pas encore migrés sont une dette
>   comptée qui ne peut que décroître. Et **70** depuis le 2026-11-09 avec
>   `lint:card-accounts` (plan M2, lot P0.c1) : les comptes d'encaissement par
>   carte du registre (`CARD_ACCOUNTS`, dans la configuration de l'API) sont
>   exactement ceux que le `CHECK card_payment_account_known` de `payment.card_payment`
>   admet — un compte au registre et absent du CHECK verrait ses paiements
>   refusés par la base au premier encaissement, un compte admis et absent du
>   registre laisserait des paiements qu'aucun adaptateur ne relit. Et **71**
>   depuis le 2026-11-12 avec `lint:write-idempotence` (plan de l'idempotence
>   des écritures, J0) : chaque route d'écriture dit pourquoi un rejeu ne la
>   refait pas — `@Idempotent` avec sa raison, ou `@IntentKey()` et un handler
>   qui scelle son intention (`runSealed`) — et les routes pas encore rangées
>   sont une dette comptée qui ne peut que décroître. Et **72** le même jour
>   avec `lint:front-intent-keys` (J5) : un appel des écrans vers une route
>   « par intention » passe la clé d'une `GestureIntents` (`intentOptions`,
>   `withIntent`), et aucune clé d'intention n'est tirée au hasard hors de la
>   brique — une clé tirée au clic rouvre le doublon que la route ferme. Et **73**
>   depuis le 2026-11-13 avec `lint:internal-objects-door` : un objet partagé ne
>   se joint que par `uncachedInternalCall` et ne répond que par `withNoStore` —
>   le cache d'un point d'entrée du Worker a resservi un « absent » à l'API
>   sans que l'objet le voie —, chaque préfixe est rejoué par le test du faux
>   cache, et le Worker se compile avec la passerelle pure. Et **74** depuis le
>   2026-11-15 avec `lint:production-subcontexts` (doc
>   `documentation/fournil/architecture-contexte-production.md`) : le fournil est
>   un noyau (`day/`) et des métiers autour ; la porte tient la carte fichier →
>   sous-contexte, les arêtes admises, l'entrée par `index.ts`, le propriétaire
>   de chaque modèle du schéma `production` et les abonnés durables entre
>   métiers, et compte ce qui viole aujourd'hui en dette décroissante. Et **75**
>   et **76** depuis le 2026-11-18 avec `lint:pim-subcontexts` et
>   `lint:pim-file-size` (plan `documentation/pim/architecture-du-referentiel.md`,
>   L0) : le référentiel se lit dans un seul sens — des référentiels de base
>   vers le catalogue, du catalogue vers les canaux, le noyau lu par tous —,
>   la carte connaît l'arborescence d'avant et d'après le déménagement, et
>   aucun fichier n'y dépasse 300 lignes hors liste admise ; ce qui viole
>   aujourd'hui est une dette comptée qui ne peut que décroître. Et **77**
>   depuis le 2026-11-19 avec `lint:pim-table-owners` (même plan, L9) : dans
>   le référentiel, un sous-contexte ne lit en Prisma que les tables qu'il
>   écrit — le propriétaire publie une lecture nommée, le lecteur la compose.
>   Et **78** depuis le
>   2026-11-19 avec `lint:order-deadline-door` (doc
>   `documentation/limites-de-commande/le-verdict-de-l-heure-limite.md`) :
>   « trop tard ? » se demande au délai de commande, `OrderDeadline` — personne
>   n'importe l'ancien jugement ni une fonction de décision du contrat hors du
>   juge pur ; la dette, comptée au départ, est vide.
>   Et **79** le même jour avec `lint:spec-http-offline` : une spec front qui
>   fournit le vrai `HttpClient` fournit aussi `provideHttpClientTesting()` —
>   sans quoi l'API de dev, quand elle tourne, répond à la place de la
>   fixture (quatorze tests de la boutique rouges en local, verts en CI).
>   Et **80** depuis le 2026-11-20 avec `lint:orderable-door` (plan
>   `documentation/comptes-client/carte-des-sites.md`, C2) : « commandable ? »
>   se lit par `isOrderable` — un lecteur qui compare `reservation === "other"`
>   à la main ignore la carte du site et vendrait au sous-compte ce que son
>   principal lui a fermé.
>   Et **81** depuis le 2026-11-21 avec `lint:workflows` : les workflows
>   GitHub passent actionlint, épinglé par version et somme — un workflow
>   n'était lu que par GitHub, et une faute s'y découvrait au lancement.
>   Et **82** depuis le 2026-11-22 avec `lint:company-archived-views` : un
>   compte supprimé (`archived_at`, « Supprimer le compte ») sort des vues du
>   staff ; toute liste de sociétés nomme `archivedAt` dans son `where`, ou
>   figure dans la liste admise avec sa raison.
>   Et **83** depuis le 2026-11-22 avec `schema-drift` : le schéma Prisma dit
>   ce que les migrations construisent — rejouées sur une base fantôme, elles
>   n'en diffèrent que par les écarts admis et datés
>   (`apps/lfd-api/prisma/schema-drift-admitted.json`). Une `onDelete`
>   oubliée ou un nom de contrainte périmé faisait proposer à la prochaine
>   migration de « corriger » la base, qui avait raison. Elle demande un
>   Postgres : en CI, elle tourne dans le premier éclat des e2e, pas dans le
>   job des portes.
>   Et **84** depuis le 2026-11-23 avec `lint:export-key-guard` (plan
>   `documentation/commandes/export/plan-export-des-ventes.md`, § 6.5) : la
>   garde de la clé d'export n'est posée que sur le contrôleur de l'export des
>   ventes — ailleurs, elle ouvrirait une route à la clé de la Direction, et à
>   quiconque la lui aurait volée.
>   Et **85** depuis le 2026-11-25 avec `lint:delivery-note-version-readers`
>   (doc `documentation/commandes/reliquat/reliquat.md`,
>   § 7) : les versions figées d'un bon de livraison ne sont lues que par
>   l'écrivain des versions et l'historique des documents — la facture et
>   « livré = Σ des BL » lisent le bon courant, jamais une version.
>   Et **86** depuis le 2026-12-05 avec `lint:cache-stamps` (plan
>   `documentation/caching-usage/plan-l-estampille-generique.md`, § 7) : un
>   cache sous estampille est accordé à ses déclencheurs — chaque sujet du
>   registre (`apps/lfd-api/src/platform/cache/cache-subjects.ts`) a son `attach_cache_stamp`
>   dans les migrations, et inversement ; un cache se crée par `StampedCaches`
>   avec un sujet inscrit et une audience ; `lru-cache` ne s'importe que dans
>   `platform/cache/` ; et les caches faits main (une mémoire et une durée de
>   vie) sont une dette comptée qui ne peut que décroître.
>   Et **87** depuis le 2026-12-05 avec `lint:database-clients` (plan
>   `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`,
>   § 2.1) : aucun client de base hors de `platform/database/` et de la
>   connexion d'écoute des estampilles (`platform/cache/pg-stamp-feed.ts`) —
>   ni `pg` importé, ni `new Client` / `new Pool`, ni second `PrismaClient` :
>   un second client écrirait sans que le signal d'écriture des caches le voie.
>   Et **88** depuis le 2026-12-05 avec `lint:pricing-snapshot-scope` (doc
>   `documentation/caching-usage/le-catalogue-en-memoire.md`) : tout devis lit
>   le catalogue en mémoire — une requête qui injecte une brique de chiffrage
>   appelle `withCatalogueSnapshot` ou passe par une brique qui la pose ; un
>   devis qui l'oublie reste juste, coûte plus cher, et aucun test ne rougit.
>   Et **89** depuis le 2026-12-05 avec `lint:gate-quality` (doc
>   `documentation/outillage/les-portes.md`) : une porte rouge dit où, au
>   même format partout — ✗ et ✓ seulement, une `doc` au catalogue, chaque
>   violation par `flag()` avec sa ligne ; le lanceur ajoute la règle, la
>   doc et la commande pour relancer, et pose une annotation GitHub en CI.
>   Toutes les portes y sont, sans dette : une porte neuve naît au format.
>   Et **90** à **93** le même jour, tirées des trente derniers échecs de CI
>   (`documentation/outillage/les-portes.md`) : `lint:copy-labels-coverage`
>   (un texte de la boutique a son libellé au back-office),
>   `lint:route-access-table` (un écran du back-office est dans la table des
>   droits), `lint:runtime-keys` (configuration, Worker, déploiement et audit
>   disent les mêmes variables) et `lint:prod-dependencies` (un paquet importé
>   par l'API est une dépendance de production — l'incident `pg` du jour) ;
>   `lint:write-idempotence` tient aussi la couverture du rejeu. Une règle
>   qu'une spec tenait seule ne se découvrait qu'en CI.
>   C'est la
>   **seule** correction faite dans le corps, parce qu'un chiffre faux se vérifie
>   en une commande et trompe tout de suite ;
> - le dossier **`documentation/pricing/`** (ouvert le 2026-09-06) et le dossier
>   **`documentation/commandes/`** (ouvert le 2026-09-07 sous le nom `order/`,
>   renommé le 2026-10-13) n'y figurent pas ;
> - rien de ce qui a été livré depuis n'y est décrit : le règlement Stripe côté
>   client, l'écran de QR de retrait, l'idempotence de passation.
>
> **Ces trous ne sont pas comblés ici, et c'est délibéré.** Une doc périmée gèle
> un chantier ; une doc réécrite de mémoire en fait dérailler plusieurs. Ce qui
> suit est le texte d'origine, mot pour mot.

Monorepo `lfd` (pnpm + turbo), branche de travail **`dev`**.

```
apps/lfd-api/                    NestJS · UN processus, DEUX bases Prisma  ← ce document
                                   src/pim/ = le référentiel (db PIM, routes /pim)
apps/lfc-ecommerce-frontend/  Angular 22 zoneless SSR · fold-ng      ─┐ frontends :
apps/lfd-backoffice-frontend/     Angular 22 · back-office staff         ─┘ CLAUDE.md de l'app
                                   src/app/pim/ = le référentiel (greffé)
apps/lfd-route-planner/          le planificateur de tournées (OSRM) — joint par la passerelle seulement
gateway/                         frontière de confiance : SEUL chemin public vers les backends
packages/                        contracts · b2b-ui · endpoints · mailer · storage · …
```

**Ce fichier est la source de vérité pour TOUS les backends du monorepo.** Les
frontends ont leurs propres `CLAUDE.md` (un dossier par composant, fold-ng
d'abord, tokens fold uniquement) — ce document ne les concerne pas, sauf les
sections transverses (documentation, JSDoc, commits, quality gates).

**Ne pas précharger la documentation.** Ouvrir un doc de `documentation/`
seulement quand la tâche courante le demande.

---

## 0. 🔴 Le back-office est EN SERVICE depuis le 2026-08-17

> 🔴 **EN RELEASE depuis le 2026-12-04 (décidé par Hugo).** L'activité
> commerciale est réelle : la parenthèse de pré-release ouverte le 2026-10-04
> est close, et **le texte ci-dessous est la règle, sans exception par
> chantier**. Un contrat servi ne se casse plus dans le même déploiement
> (étendre, basculer, resserrer), une migration est additive et réversible, et
> une donnée en base est une donnée réelle. Les plans qui s'autorisaient une
> casse « en pré-release » ne le peuvent plus : à relire avant de les bâtir.

Le back-office staff (`lfd-backoffice-frontend` + `/admin/*` du backend B2B) est
**ouvert à l'usage commercial réel**. Ce n'est plus une maquette qu'on itère : des
comptes clients y sont créés, des accès y sont ouverts, des e-mails en partent.

La base de commerce de production a été **remise à blanc la veille** (2026-08-16)
pour partir d'un état propre. Tout ce qui s'y trouve désormais est **de la donnée
réelle** — il n'y a plus de « données de test à jeter » en production.

Ce que ça change concrètement, pour tout travail qui touche le B2B :

- **Aucune remise à blanc, aucune suppression de masse.** Le script qui le
  permettait a été supprimé volontairement le jour même. Le geste, s'il redevenait
  nécessaire, est décrit — sans outil — dans
  [`documentation/ops/runbook.md`](documentation/ops/runbook.md).
- **Les migrations sont additives et réversibles.** Un déplacement de données se
  fait en trois déploiements : étendre, basculer, resserrer. Plus de
  `migrate reset`, plus de colonne supprimée dans le même passage.
- **Un contrat déjà servi ne se casse pas.** Le champ qu'un front en ligne lit se
  déprécie, il ne disparaît pas dans le même déploiement.
- **Les messages d'erreur sont lus par du personnel qui n'a pas le code sous les
  yeux.** Un refus doit nommer le cas réel et le geste de sortie (cf.
  `CompanyAlreadyHasOwnerError`, réécrite pour ça le 2026-08-16).
- **Un e-mail parti est parti.** Une adresse en rebond dur entre en liste de
  suppression chez Resend et n'en sort qu'à la main — `mailSent: true` atteste
  que Resend a accepté, pas que le message est arrivé.
- **Merger dans `main` déploie.** Ce n'est plus un environnement de démonstration :
  un merge est une mise en production, et le contrôle associé est dans le runbook.

**Le réflexe :** avant toute opération sur la production, se demander ce qu'elle
détruit si elle se trompe. Si la réponse n'est pas « rien », proposer le geste et
laisser Hugo décider — ne pas l'exécuter d'autorité.

---

## 1. Les deux backends ne partagent pas leurs données

Bounded contexts distincts, **schémas Postgres séparés dans UNE seule base** :

|                     | PIM                                                 | B2B platform                   |
| ------------------- | --------------------------------------------------- | ------------------------------ |
| Langage ubiquitaire | catalogue produit, SKU, canaux, fiche réglementaire | commerce, client pro, commande |
| Schéma Postgres     | `pim`                                               | `public` (+ `growth`, `ops`)   |
| `User` désigne      | le staff                                            | le client (customer)           |

🔴 **Une seule base, une seule URL, un seul client Prisma.** `prisma/schema/datasource.prisma`
déclare tous les schémas (`public`, `growth`, `ops`, `pim` et ceux des blocs, `cart` et `legal_entities` compris — la liste fait foi), et `AppConfig` ne lit
que `DATABASE_LFD_URL` — plus `DATABASE_LFD_LISTEN_URL`, l'adresse directe de la même base pour l'écoute des estampilles, vérifiée par le workflow de déploiement (décidé par Hugo le 2026-12-05). Le référentiel a eu sa propre base ; il ne l'a plus
depuis B4 (`test/setup-test-database.ts` le dit à sa première ligne de
commentaire).

**Ce que ça change, et c'est tout le sujet :** la frontière n'est plus tenue par
la physique. Une jointure `lafoliecoffee` → `pim` **marcherait**. Elle reste interdite,
mais par **discipline**, et une discipline se perd là où une impossibilité tient
toute seule. Écrire que c'est impossible est la meilleure façon que ça revienne
le jour où quelqu'un constatera que ça marche.

Un backend **ne lit jamais** les tables de l'autre. La référence croisée se fait
par identifiant opaque + **snapshot** (une `OrderLine` B2B porte le SKU PIM en
`string` avec copie du prix/nom/TVA au moment de la commande) — jamais par
jointure ni par import de modèle Prisma.

Depuis le **2026-09-03**, les deux portes le tiennent pour de bon :

- `lint:context-boundaries` n'autorise plus `lafoliecoffee → pim` que par
  `pim/channels/b2b-platform/` — le canal que le référentiel publie POUR la
  plateforme, et où tout est classe abstraite. Atteindre l'intérieur du PIM
  échoue en nommant la surface légitime. Deux exceptions datées subsistent
  (le recalcul des mentions d'allergènes), chacune avec sa raison ; la liste ne
  grandit pas, elle se vide.
- `lint:cross-schema-join` **lit** désormais les schémas dans le `datasource`
  au lieu de les recopier. Sa liste en dur portait `staff` et `lafoliecoffee`, qui n'ont
  jamais été des schémas Postgres, et ignorait `ops`, qui en est un : une même
  requête `public × ops` passait sous l'ancienne liste et échoue sous la
  nouvelle.

⚠️ Ce que ces deux-là ne tiennent pas : une classe de `platform/` qui interroge
les tables d'un domaine en Prisma direct. Le graphe d'imports ne la voit pas,
et la porte SQL ne lit que le SQL écrit à la main. C'est arrivé deux fois —
d'où la troisième porte, `lint:prisma-model-ownership` (2026-09-09) : un modèle
n'est lu que par le bloc qui l'écrit. (Cette phrase disait « ne tient toujours
pas » jusqu'au 2026-10-19, six semaines après que la brèche a été fermée. Seule
limite : une table que personne n'écrit n'a pas de propriétaire, et la porte
se tait.)

Corollaire : pas de `packages/shared-types` global qui mélangerait les deux
langages. Un type partagé n'est légitime que s'il est vraiment transverse
(stockage, utilitaires) — sinon il duplique une frontière au lieu de la tenir.

---

## 2. SOLID — ce que ça veut dire ici

- **SRP** — une raison de changer par fichier. Un contrôleur traduit HTTP ; un
  service applicatif orchestre une intention ; un repository persiste ; une
  entité protège ses invariants. Dès qu'une unité gagne une seconde
  responsabilité, on la coupe.
- **OCP** — on étend par un nouveau handler / driver / projection, pas en
  ajoutant une branche à un `switch` sur un discriminant. Un poste de plus qui
  écoute le fournil (`production/channels/packing/`, `production/channels/delivery/`)
  = un canal de plus, pas un `if` de plus.
- **LSP** — un sous-type est substituable : pas de précondition resserrée, pas
  d'exception qu'un contrat parent ne déclare pas. Les schémas Zod restent
  structurellement compatibles.
- **ISP** — interfaces étroites. Un port de lecture et un port d'écriture sont
  **deux** interfaces (`CatalogueReader` ≠ `ProductRepository`) : un consommateur
  ne dépend que des méthodes qu'il appelle réellement.
- **DIP** — le domaine dépend d'abstractions, l'infra de concrétions. Un service
  applicatif dépend d'un **port** (`domain/ports/product.repository.ts`), jamais
  de `PrismaService` ni d'un type `Prisma.*`. Les ports sont injectés par token
  Nest ; l'implémentation Prisma vit dans `infrastructure/`.

---

## 3. DDD — découpage et couches

Un dossier de `src/` est un **bloc** ; à l'intérieur, un sous-dossier est un
**bounded context** nommé dans le langage métier — `lafoliecoffee/account/`,
`lafoliecoffee/orders/`, `pim/catalogue/`, `production/`. À l'intérieur d'un contexte,
quatre couches et une seule direction de dépendance :

⚠️ Cette phrase citait `catalogue/`, `channels/` et `orders/` comme s'ils
étaient à la racine de `src/`. Ils ne l'ont jamais été depuis le découpage en
blocs (corrigé le 2026-09-13) : un chemin faux dans le document qui fait
autorité envoie chercher un dossier qui n'existe pas.

```
src/<contexte>/
├── domain/               ← ne dépend de RIEN (ni Nest, ni Prisma, ni HTTP, ni Zod)
│   ├── entities/         invariants, factories, méthodes de comportement
│   ├── value-objects/    Sku, LocalizedText, NutritionDeclaration… immuables, auto-validés
│   ├── services/         logique pure multi-entités (ex. sku-generator)
│   ├── ports/            interfaces de persistance / d'horloge / d'ID
│   └── errors/           les erreurs propres au contexte
├── application/          orchestre : lit des ports, appelle le domaine, écrit
├── infrastructure/       adaptateurs Prisma / HTTP sortant qui IMPLÉMENTENT les ports
└── http/                 contrôleurs : validation Zod, mapping vers/depuis l'application

```

### Les blocs de `src/`

Un bloc **est** un dossier de premier niveau, et la frontière se voit en ouvrant
`src/` — c'est tout l'objet du découpage. `lint:context-boundaries` transcrit la
matrice ; elle tient en huit lignes parce que l'arborescence la dessine.

> ⚠️ **Cette section a dit « quatre blocs » jusqu'au 2026-09-13**, en n'en
> nommant que cinq. Il y en avait **huit** : `handover`, `ops` et `dev`
> manquaient. La porte, elle, les connaissait tous les trois — c'est donc le
> document qui était en retard, pas le code, et c'est le pire sens : une
> matrice incomplète ne refuse rien, elle laisse croire qu'un dossier n'a pas
> de règle.

```
src/
├── staff/        ▸ LE SOCLE PARTAGÉ — qui est qui, qui peut quoi
│   ├── directory/      l'annuaire des personnes
│   ├── permissions/    rôles, dérogations, résolution d'accès
│   ├── invitations/    ouverture d'accès, péremption, première entrée
│   └── notifications/  la cloche du back-office
├── pim/          ▸ LE RÉFÉRENTIEL — sa base, ses canaux, routes sous `/pim`
├── media/        ▸ LA MÉDIATHÈQUE — le fonds d'images, routes sous `/media`
│                   Sortie du référentiel le 2026-09-23 : les fiches en
│                   portent, les familles aussi, la vitrine en portera — aucun
│                   d'eux ne la possède. DEUX canaux, un par sens (cf. plus bas)
├── lafoliecoffee/ ▸ L'APPLICATION LA FOLIE COFFEE — account, orders, pricing, catalog…
│                   Nommée ainsi par Hugo le 2026-11-10 : elle vend aussi aux
│                   particuliers. Les valeurs écrites `b2b.…` gardent leur nom
├── production/   ▸ LE FOURNIL — schéma `production`, ses tables, son agrégat
│                   channels/commerce/ = la porte que le commerce implémente
├── handover/     ▸ LE RETRAIT — le transfert de garde, comptoir ou livraison
│                   sorti du fournil le 2026-09-10 : sa clé est la COMMANDE,
│                   pas la journée. Le SEUL bloc à déclarer un canal ET à en
│                   implémenter un autre (cf. plus bas)
├── delivery/     ▸ LA LIVRAISON — la flotte, le départ des tournées, puis
│                   les tournées. Ouvert le 2026-09-29 (plan de tournée,
│                   lot 2). SON schéma `delivery` depuis le 2026-09-30
│                   (Q10 révisée) ; canal `channels/commerce/` que le
│                   commerce implémente. Cf. livraisons/architecture-
│                   isolation-livraison.md
├── packing/      ▸ LE COLISAGE — le poste qui met les commandes au bac.
│                   Ouvert le 2026-10-04 (plan colisage, lot K1) : son schéma
│                   `packing`, tenu EN OMBRE par les faits que le fournil
│                   publie (`production/channels/packing/`). Personne ne
│                   l'importe. Cf. colisage/colisage.md
├── mail/         ▸ LES E-MAILS — reçoit les demandes, compose, envoie, suit.
│                   Ouvert le 2026-11-06 (plan service d'e-mails, lot S0) :
│                   son schéma `mail`, sans métier propre. Tous les blocs
│                   métier l'atteignent par `mail/channels/` SEULEMENT.
│                   Cf. mail/plan-service-e-mails.md
├── payment/      ▸ L'ENCAISSEMENT — encaisse et rembourse pour un sujet
│                   opaque, sans métier propre, agnostique de l'application et
│                   du moyen. card/ (la carte), link/ (les liens),
│                   transfer/ (les virements reçus), channels/ (ce que les
│                   autres blocs atteignent).
│                   Cf. payment/les-liens-de-paiement.md
├── shop-cart/    ▸ LE PANIER — enregistrer et relire le panier en cours, dans
│                   son schéma `cart`, sans clé étrangère. Sorti des commandes
│                   le 2026-11-20 ; le chiffrage reste au commerce, qui
│                   l'atteint par `shop-cart/channels/` SEULEMENT.
│                   Cf. commandes/le-panier.md
├── recurring/    ▸ LES PANIERS RÉCURRENTS — le gabarit et ses échéances, dans
│                   son schéma `recurring`, sans clé étrangère. Il DÉCLARE
│                   `recurring/channels/commerce/` (passer une échéance,
│                   l'acheteur, les articles, les CGV) et le commerce
│                   l'implémente. Cf. commandes/paniers-recurrents/
├── events/       ▸ LES ÉVÉNEMENTS — une journée d'event et ses fiches de
│                   fonction, dans son schéma `events`, sans clé étrangère.
│                   Transverse : chaque événement nomme ses applications.
│                   Il n'importe que staff et platform, et IMPLÉMENTE
│                   `production/channels/events/` (les fiches du dossier du
│                   jour) ; seule la racine l'importe. Cf. evenements/plan-evenements.md
├── legal-entities/ ▸ LA SOCIÉTÉ — l'entité émettrice, son compte créancier, le
│                   gel du titulaire, dans SON schéma `legal_entities`, sans
│                   clé étrangère. N'importe que staff et platform ; atteinte
│                   par `legal-entities/channels/` SEULEMENT.
│                   Cf. comptabilite/facturation/plan-legal-entities.md
├── invoicing/    ▸ LA FACTURE — émet factures et avoirs pour qui le demande,
│                   sans métier propre (préfixe, compteur, PDF, Factur-X).
│                   N'importe que staff, platform, et les canaux de
│                   legal-entities et payment ; atteint par
│                   `invoicing/channels/` SEULEMENT.
│                   Cf. comptabilite/facturation/le-bloc-invoicing.md
├── ops/          ▸ LA CARTE DE SANTÉ — health, sondes, journal, trafic, vitals
│                   il OBSERVE et ne possède rien
├── platform/     ▸ TECHNIQUE PURE — zéro connaissance métier
│                   auth, config, database, mailer, bus, http, errors…
├── appBootstrap/ racine de composition : AppModule + les bindings de ports
├── dev/          ▸ L'OUTILLAGE — semis de démonstration. MÊME bloc que la
│                   racine pour la porte, et pour la même raison : semer demande
│                   de faire tourner les VRAIS handlers
└── main.ts
```

| Depuis ↓ vers →      | `staff`          | `pim`               | `media`             | `lafoliecoffee` | `production`        | `handover`          | `ops` | `delivery`          | `packing`           | `mail`              | `payment`           | `shop-cart`         | `recurring`         | `events` | `legal-entities`    | `invoicing`         | `platform` |
| -------------------- | ---------------- | ------------------- | ------------------- | --------------- | ------------------- | ------------------- | ----- | ------------------- | ------------------- | ------------------- | ------------------- | ------------------- | ------------------- | -------- | ------------------- | ------------------- | ---------- |
| **`staff`**          | —                | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`pim`**            | ✓ (autorisation) | —                   | **port uniquement** | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`media`**          | ✓ (autorisation) | **port uniquement** | —                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`lafoliecoffee`**  | ✓ (autorisation) | **port uniquement** | ✗                   | —               | **port uniquement** | **port uniquement** | ✗     | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | ✗        | **port uniquement** | **port uniquement** | ✓          |
| **`production`**     | ✓ (autorisation) | ✗                   | ✗                   | **✗**           | —                   | ✗                   | ✗     | ✗                   | **✗**               | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`handover`**       | ✓ (autorisation) | ✗                   | ✗                   | **✗**           | **port uniquement** | —                   | ✗     | **port uniquement** | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`delivery`**       | ✓ (autorisation) | ✗                   | ✗                   | **✗**           | **port uniquement** | ✗                   | ✗     | —                   | **port uniquement** | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`packing`**        | ✓ (autorisation) | ✗                   | ✗                   | ✗               | **port uniquement** | **port uniquement** | ✗     | ✗                   | —                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`mail`**           | ✓ (autorisation) | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | —                   | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`payment`**        | ✓ (autorisation) | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | —                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`shop-cart`**      | ✗                | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | —                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`recurring`**      | ✓ (autorisation) | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | —                   | ✗        | ✗                   | ✗                   | ✓          |
| **`events`**         | ✓ (autorisation) | ✗                   | ✗                   | ✗               | **port uniquement** | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | —        | ✗                   | ✗                   | ✓          |
| **`legal-entities`** | ✓ (autorisation) | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗        | —                   | ✗                   | ✓          |
| **`invoicing`**      | ✓ (autorisation) | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗        | **port uniquement** | —                   | ✓          |
| **`ops`**            | ✗                | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | —     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | ✓          |
| **`platform`**       | ✗                | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗        | ✗                   | ✗                   | —          |
| **`appBootstrap`**   | ✓                | ✓                   | ✓                   | ✓               | ✓                   | ✓                   | ✓     | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓        | ✓                   | ✓                   | ✓          |
| **`dev`**            | ✓                | ✓                   | ✓                   | ✓               | ✓                   | ✓                   | ✓     | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓        | ✓                   | ✓                   | ✓          |

🔴 **`pim` et `media` sont les deux aux DEUX CÔTÉS d'un canal** — le cas que
`handover` était seul à connaître. Chacun déclare ce dont il a besoin et
implémente ce que l'autre demande :

| Canal                      | Déclaré par    | Implémenté par | Ce qu'il porte                |
| -------------------------- | -------------- | -------------- | ----------------------------- |
| `pim/channels/media/`      | le référentiel | la médiathèque | « décris-moi ces images »     |
| `media/channels/carriers/` | la médiathèque | le référentiel | « qui affiche cette image ? » |

C'est la forme normale de deux contextes qui ont besoin l'un de l'autre sans
que l'un possède l'autre. La bibliothèque n'appartient à personne : les fiches
en portent, les familles aussi, la vitrine en portera.

**`ops` a la ligne la plus stricte de la matrice, et c'est voulu** : il observe,
il ne possède rien. N'ayant aucun métier, il n'a rien à lire chez les autres
blocs — et personne ne l'importe en retour. C'est aussi ce qui rendra son
déménagement facile le jour où il deviendra sa propre application.

**`dev` a les droits de la racine parce qu'il EST la racine**, du point de vue
de la porte : semer un corpus demande de faire tourner les vrais handlers de
commande contre la vraie base, et un seed qui doublerait ce qu'il sème cesserait
d'éprouver ce qu'il prétend préparer. Il en a donc aussi la contrainte —
**personne ne l'importe en retour**. Un contexte métier qui lirait `dev/` aurait
fait de son jeu de démonstration une dépendance de production.

🔴 **`handover` est le seul bloc des deux côtés d'un canal.** Il DÉCLARE
`handover/channels/commerce/` — ce que le commerce lui sert — et IMPLÉMENTE
`production/channels/handover/` — ce que le fournil lui demande. Le lire comme
un sous-dossier du fournil serait la faute : il en est sorti le 2026-09-10
précisément parce que sa clé d'identité est la **commande**, sans journée ni
clôture, là où la production est en forme de **jour**.

Depuis le 2026-10-01, il implémente aussi `delivery/channels/handover/` — ce
que la livraison lui demande au départ d'une tournée (« lesquelles sont
retenues ? », « elles sont parties ») : la garde passe au livreur, et c'est le
retrait qui tient la garde (`documentation/livraisons/livreur/a-la-porte.md`, BQ).

Depuis le 2026-10-08, `handover/channels/commerce/` et
`delivery/channels/commerce/` portent **les deux sens** : chacun garde les
lecteurs que le commerce implémente, et porte aussi un lecteur **déclaré et
implémenté par le bloc lui-même**, que la comptabilité du commerce lit pour le
dossier de facturation (`OrderHandoverHistoryReader`, `OrderDeliveryHistoryReader` —
[`documentation/comptabilite/facturation/simulateur-dossier-de-facturation.md`](documentation/comptabilite/facturation/simulateur-dossier-de-facturation.md)).
Lectures synchrones, par lot ; `handover → lafoliecoffee` et `delivery → lafoliecoffee` restent interdits.

Depuis le 2026-10-21, `packing/channels/commerce/` porte un lecteur de la même
forme : `PackedResuppliesReader`, **déclaré et implémenté par le colisage**,
que la réception d'un réassort lit pour se pré-remplir de la quantité
réellement emballée (plan
[`documentation/reassort-boutiques/README.md`](documentation/reassort-boutiques/README.md), R3b).
D'où la case `lafoliecoffee → packing : port uniquement` ; `packing → lafoliecoffee` reste interdit.

🔴 **`delivery` écoute la clôture du fournil par un canal** (2026-10-04,
Hugo, option B — `documentation/livraisons/tournees/composition-automatique.md`,
§2.2). La matrice interdisait `production ↔ delivery` dans les deux sens, au
temps où les domaines s'appelaient en direct. Une arête **à sens unique, sur un
fait**, ne couple pas de la même façon : la livraison s'abonne à
`production.day_closed` par `production/channels/delivery/`, et lit le détail
des commandes au commerce comme avant. `production → delivery` reste interdit :
le fournil publie, il ne sait pas qui écoute. Le commerce ne relaie pas les
faits des autres — il n'est pas un hub.

🔴 **`packing` ne lit le fournil que par son canal** (2026-10-04 ; référence
[`documentation/colisage/colisage.md`](documentation/colisage/colisage.md) §2). Le fournil DÉCLARE et publie `production/channels/packing/` — les
faits de la liste à coliser, de la remise et du retour. `production →
packing` reste interdit : le fournil publie, il ne sait pas qui écoute. Depuis
K3c (2026-10-05), l'ancien poste du fournil, l'ombre et sa route de contrôle
sont retirés : le colisage est le seul poste. `production_day.packing_owner`
reste en base et nomme encore `legacy` les journées colisées avant la bascule.

🔴 **Le colisage écoute le retrait par un canal** (2026-11-03, Hugo, option b ;
[`documentation/commandes/reliquat/reliquat.md`](documentation/commandes/reliquat/reliquat.md) §8).
Le retrait DÉCLARE `handover/channels/packing/` — le fait `handover.handed_over` —
et le colisage s'y abonne (`@DurableHandler`) pour sortir de sa liste la fiche
d'un envoi remis sans avoir été colisé. `handover → packing` reste interdit :
le retrait publie, il ne sait pas qui écoute.

🔴 **Le fournil lit ce qui attend le four au colisage** (2026-10-28, Hugo ;
[`documentation/fournil/la-fiche-d-atelier.md`](documentation/fournil/la-fiche-d-atelier.md) §3).
La production DÉCLARE `OvenWaitingOrdersReader` dans `production/channels/packing/`
et le colisage l'IMPLÉMENTE (`BoardOvenWaitingOrdersReader`), avec la règle
même de la Supervision (`awaitingProduction`) ; `appBootstrap/packing-feed.module.ts`
les relie. C'est la figure de `PackedOrdersReader` (K3a), le premier port de
ce sens : le fournil ne lit aucune table du colisage, il lit une réponse.
`production → packing` reste interdit. Une panne du colisage ne retient pas la
fiche d'atelier : `waitingOrders` vaut `null` et la panne est journalisée.

🔴 **`delivery` implémente ce que le colisage déclare** (2026-10-04, K2b ; référence
[`documentation/colisage/colisage.md`](documentation/colisage/colisage.md) §2, §4.2). Le colisage tient le CONTENU des contenants ; la livraison garde le
BAC (code court, QR, chargement, « Partir »). Le colisage déclare
`packing/channels/delivery/` — `BinDesk` (déclarer, annuler, partager un bac,
proposer, « ces bacs sont-ils vivants ? »), que la livraison implémente dans la
transaction de l'appelant, et `ContainerManagedOrders`, qu'il implémente
lui-même et que les anciennes routes des bacs lisent pour refuser une commande
gérée au colisage. `packing → delivery` reste interdit : le colisage ne sait
pas qui le branche, et « Proposer » ne fait donc pas de cycle.

🔴 **`mail` est consommé par TOUS les blocs métier, par son canal seulement**
(2026-11-06, Hugo ;
[`documentation/mail/plan-service-e-mails.md`](documentation/mail/plan-service-e-mails.md),
C1–C2). Le bloc n'a pas de métier propre : il reçoit des demandes
(« l'e-mail _commande passée_, à cette personne, avec ces données »), compose,
envoie et garde le suivi. Il DÉCLARE et IMPLÉMENTE lui-même
`mail/channels/requests/` (`Mail`, typée par modèle), et c'est la seule
surface qu'un autre bloc atteint — `staff`, `production` et `payment` compris : n'importer
que ce canal ne couple à rien d'autre, et une porte déclarée dans `platform/`
aurait perdu le typage des 32 modèles. `mail` n'importe que `platform` et
`staff` (l'autorisation de l'éditeur) ; `staff ↔ mail` se lisent donc dans les
deux sens, par des fichiers distincts — la figure de `handover`. `mail → <bloc
métier>` reste interdit : le service ne sait pas qui lui écrit. `ops` ne
l'atteint pas.

🔴 **`payment` encaisse et rembourse pour un sujet opaque** (2026-11-09,
Hugo ;
[`documentation/payment/le-bloc-payment.md`](documentation/payment/le-bloc-payment.md),
§ 1 ; bloc `payment` décidé par Hugo le 2026-11-22,
[`documentation/payment/les-liens-de-paiement.md`](documentation/payment/les-liens-de-paiement.md)).
Agnostique de l'application et du moyen : il ne sait pas ce qu'est une
commande, seulement `(subject_type, subject_id)`, et range un sous-dossier par
moyen — `payment/card/` aujourd'hui, `payment/link/` avec les liens ; le
prélèvement et le virement y viendront le jour où leur mécanique bancaire
sortira de la facturation. Comme `mail`, il n'a pas de métier propre et les
blocs métier ne l'atteignent que par son canal (`payment/channels/`) —
aujourd'hui le seul `lafoliecoffee`, d'où la case `port uniquement`. Comme
`production` avec `channels/commerce/`, il DÉCLARE `payment/channels/subjects/`,
que chaque bloc métier sujet implémente et qu'`appBootstrap` relie. `payment`
n'importe que `staff` (autorisation), `platform` et le canal `mail/channels/` ;
`payment → <bloc métier>` reste interdit. Le canal des e-mails sert l'avis à
la comptabilité d'un paiement par lien encaissé : un besoin de toutes les
applications qui encaisseront, donc du bloc qui encaisse, pas de chacune
(§ 5 de la même doc). Son schéma Postgres s'appelle `payment` ; les faits
gardent leur nom `card_payment.*` : ce sont des valeurs écrites, elles ne se
renomment pas.

🔴 **`legal-entities` est la société qui vend et encaisse** (plan
[`documentation/comptabilite/facturation/plan-legal-entities.md`](documentation/comptabilite/facturation/plan-legal-entities.md),
§ 2.1). L'entité émettrice, son compte créancier et le gel du titulaire
(`first_mandate_issued_at`) sont une règle de la société, pas d'un métier :
le bloc est au bas des flèches de la facturation. Il n'importe que `staff`
(qui propose, qui confirme un compte) et `platform` ; `lafoliecoffee`
l'atteint par `legal-entities/channels/` seulement, et `invoicing` et
`payment` en feront autant. `legal-entities → <bloc métier>` reste
interdit. La table vit dans le schéma Postgres `legal_entities`, et aucune
clé étrangère ne la vise : une société ne se supprime pas (un déclencheur
`BEFORE DELETE` le refuse), et le geste qui écrit un identifiant de société
le relit par le canal. Le modèle `LegalEntity` est déclaré au bloc dans
`lint:prisma-model-ownership`, qui le tient par la règle ordinaire du
propriétaire.

🔴 **`invoicing` émet la facture pour qui la demande**
([`documentation/comptabilite/facturation/le-bloc-invoicing.md`](documentation/comptabilite/facturation/le-bloc-invoicing.md)). Une seule suite de numéros par société émettrice, quelle que soit
l'application qui vend : le bloc n'a pas de métier propre, comme `mail` et
`payment`. Il n'importe que `staff` (l'autorisation de ses routes),
`platform`, et les canaux de `legal-entities` (l'identité imprimable) et de
`payment` (le règlement du sujet `invoice`) ; il n'envoie aucun e-mail.
`lafoliecoffee` l'atteint par `invoicing/channels/` seulement ;
`invoicing → <bloc métier>` reste interdit. L'application lui demande une
facture ou un avoir (`channels/requests/`, une seule classe l'injecte :
`OrderInvoiceRequests`), lit ce qu'il sait répondre
(`channels/readings/`) et écoute ses faits (`channels/facts/`). Les clés étrangères déclarées
qui traversent un propriétaire sont tenues par `lint:prisma-model-ownership`
(liste admise et datée dans `prisma-model-ownership-debt.json`).

🔴 **`production → lafoliecoffee` est INTERDIT**, et c'est le sens qui compte. Le fournil
DÉCLARE ce dont il a besoin (`production/channels/commerce/`) et le commerce
l'implémente ; `appBootstrap` les relie. Un contexte qui publie un port ne doit
pas connaître ceux qui le branchent — sans quoi la dépendance revient par
l'autre bout, et on a deux blocs qui se tiennent l'un l'autre.

La production ne connaît une commande que par un **identifiant opaque + un
snapshot**, exactement comme `lafoliecoffee` connaît un SKU du référentiel. Elle a son
propre schéma Postgres, et aucune clé étrangère ne traverse : une commande
annulée ne fait pas disparaître ce qu'on a fabriqué.

`platform` ne connaît **aucun** contexte : une brique technique qui sait qu'un
annuaire staff existe n'est plus une brique technique. Quand elle a besoin d'un
fait métier — résoudre un principal, un accès staff — elle déclare un **port**,
et c'est `appBootstrap/` qui le relie à son adaptateur. Personne n'importe
`appBootstrap`.

🔴 **`src/lafoliecoffee/shared/` est le premier dossier partagé au niveau d'un bloc
métier** (2026-09-15, `shared/photo-cards/` — doc
[`documentation/comptes-client/notes-du-commercial.md`](documentation/comptes-client/notes-du-commercial.md)).
Il est admis parce que la **règle** est commune, pas seulement le code : une
liste ordonnée de cartes à photo, bornée, permutée exactement, dont les
étapes de livraison et les notes du commercial obéissent à la même mécanique.
Ce qui diverge — borne, côté d'ajout, longueurs, mots des refus, identité,
verrou, clé de stockage, trace — y entre en **paramètre**, et chaque contexte
garde son vocabulaire public (`DeliveryProcedure.addStep` délègue, il ne
disparaît pas). Du code seulement semblable n'y a pas sa place : deux usages
qui divergeront se dupliquent. Il reste dans le bloc — `lafoliecoffee/shared` n'est
importé que par `lafoliecoffee/`, et n'importe que `platform/`.

⚠️ **Une frontière qu'on ne franchit qu'en SQL est franchie quand même.** Le
gate lit les imports ; il ne verra pas une classe de `platform/` qui interroge
les tables d'un domaine en Prisma direct. C'est arrivé deux fois, et c'est
`lint:prisma-model-ownership` qui le tient depuis le 2026-09-09 (corrigé ici le
2026-10-19).

🔴 **Le propriétaire parle de ce qui est à lui** (décidé par Hugo le
2026-11-15, sur le découpage du fournil). Celui qui écrit une table est le seul
à savoir ce qu'elle veut dire — qu'une journée « arrêtée » se lit sur telle
colonne, qu'une ligne retirée ne compte plus. Donc :

- **Il publie ses lectures.** Un autre métier ne lit pas ses tables : il
  appelle une lecture nommée que le propriétaire déclare (un port étroit par
  capacité, ISP — jamais une classe `XReadings` fourre-tout) et implémente
  avec **la même requête** qu'aurait écrite l'appelant, jamais « tout charger
  puis filtrer ». Le propriétaire peut alors changer ses tables sans prévenir
  personne, tant que ses réponses restent les mêmes.
- **Il émet ses faits.** Un fait dit ce que le propriétaire a fait ou décidé,
  dans ses mots, écrit dans la boîte d'envoi dans la même transaction que
  l'état. Un geste réellement partagé avec un voisin (la remise d'une fournée
  au colisage, une demande de retour et sa réponse) peut nommer ce voisin :
  c'est le propriétaire qui le décide. Ce qui ne passe pas, c'est un mot qui
  ne dit plus rien de vrai (un « ancien poste » retiré, une « ombre »
  disparue).
- **Le catalogue se lit dans la porte.** L'`index.ts` (ou le canal) range ces
  lectures et ces faits sous un titre — « ce que la journée sait répondre » —
  pour qu'un nouveau métier voie d'un coup d'œil ce qu'il peut demander.

Ce que la règle n'exige pas : un port **à l'intérieur** d'un métier (son
adaptateur lit ses propres tables), ni une jointure entre domaines pour un
tableau de bord — une vue lourde se bâtit sur les lectures publiées ou sur une
projection tenue par les faits. Référence :
`apps/lfd-api/src/production/day/index.ts` et
[`documentation/fournil/architecture-contexte-production.md`](documentation/fournil/architecture-contexte-production.md)
(« Le propriétaire parle de ce qui est à lui »), [`plan-faits-agnostiques.md`](documentation/fournil/plan-faits-agnostiques.md) § 1.

Règles non négociables :

- **La validation vit dans le domaine.** L'entité ou le value object refuse une
  donnée invalide dans son constructeur / sa factory. Le contrôleur valide la
  **forme** du payload (Zod), pas la règle métier ; il ne revalide pas ce que
  l'entité garantit déjà.
- **Aucun type Prisma ne franchit `infrastructure/`.** Les mappers convertissent
  ligne ↔ entité dans l'adaptateur. Si un `Prisma.ProductGetPayload` apparaît
  dans `application/` ou `http/`, la frontière est cassée.
- **Effets de bord par un port explicite** : temps (`Clock`), identifiants
  (`IdGenerator`), aléa, réseau. Le domaine reste pur et déterministe — c'est ce
  qui le rend testable sans Nest.
- **Argent en centimes**, entiers. Jamais de flottant.
- **Pas de DELETE physique** sur les agrégats métier : archivage / statut.
- **Erreurs par catégorie** — `DomainError` (400) / `BusinessError` (409) /
  `ResourceNotFoundError` (404) / `TechnicalError` (500), définies dans
  `src/platform/shared/errors/app-error.ts`. Jamais de `throw new Error(...)` brut depuis
  le domaine ou l'application, jamais d'`HttpException` en dehors de `http/`.
  Traduire en statut HTTP est le travail du seul `AppErrorFilter`. Jamais
  d'erreur avalée en silence.
- **Le mur tenant est dans la requête, pas dans le service.** Sur le B2B, toute
  lecture/écriture d'une collection murée porte `company_id` (issu du
  `Principal`, résolu **en base** — le token n'atteste que le `sub`) dans le
  `where`, y compris les agrégats et les `count`. Un `where` sans le mur est un
  bug de sécurité, pas un oubli de filtre.
- **Une migration ajoute une ressource, jamais un droit à un rôle.** Elle peut
  ajouter une valeur à `StaffResource` ; elle n'écrit **jamais** dans
  `staff_role_definitions` ni dans `staff_permission_overrides`. Qui a quel
  droit se règle à l'écran (`/admin/staff-roles`). Une ressource neuve
  s'accorde à l'admin **à l'écran** tant que l'admin n'est pas calculé.
  `ROLE_GRANTS` n'est qu'une graine (base vierge, dev, e2e), plus une source :
  le runtime ne la lit pas. Seule exception, datée : la bascule des droits par
  geste (`20261001130200`, plan
  [`documentation/livraisons/droits/plan-droits-par-geste.md`](documentation/livraisons/droits/plan-droits-par-geste.md)).
  `lint:no-role-grants-in-migrations` le tient.
- **L'environnement se lit uniquement via `AppConfig`** (`src/platform/config/`) —
  interdiction ESLint de `process.env` partout ailleurs, allowlist explicite.

### 3.1 Agrégats — porter les invariants, pas les contourner

Un agrégat n'est pas un sac de données : c'est le **gardien d'un invariant**. Dès
qu'un contexte a un **état et des transitions** (un abonnement actif/en
pause/annulé, une commande en attente→payée→livrée, une société non-validée→
active), l'invariant se code **dans l'agrégat**, et le cycle de vie est **toujours**
le même :

```
charger l'agrégat (repo.load → toDomain)
   → muter par une MÉTHODE MÉTIER (aggregate.pause(), order.markPaid(), …)
        cette méthode REFUSE la transition illégale (lève une DomainError/BusinessError)
   → repo.save(aggregate)   (l'adaptateur lit toPersistence())
```

**Interdit — le smell « transaction script » :**

- Une méthode de repo qui **écrit une colonne à partir de primitives** :
  `repo.setStatus(id, status)`, `repo.updateIdentity(id, {...})`,
  `repo.upsertOccurrence({...})`, `repo.markActive(id)`. Le repo devient un CRUD,
  et l'invariant (« peut-on annuler un abonnement déjà annulé ? », « override
  d'une échéance sur un abonnement clos ? ») se retrouve **dans le handler**, donc
  invisible au prochain handler qui touche le même agrégat.
- Un invariant vérifié **sur une `*.View`** (un modèle de **lecture**) puis suivi
  d'une écriture nue. Une vue n'a pas de comportement : elle ne peut rien garantir.
- Recalculer prix / TVA / total **dans le handler** au lieu d'une méthode de
  l'agrégat ou d'un service de domaine appelé par lui.

**Obligatoire :**

- Le **port d'écriture prend et rend l'agrégat** : `save(aggregate)` /
  `load(id): Promise<Aggregate | null>`, jamais une dizaine d'écritures ciblées.
- L'adaptateur Prisma porte **les deux mappers** : `toDomain(row)` (rehydrate
  l'agrégat, ses value-objects revalident) et `toPersistence()` (getters de
  l'agrégat → ligne). Aucun type `Prisma.*` ne franchit `infrastructure/`.
- Les **value-objects** portent la validation de forme métier (`Siret` = 14
  chiffres, `EmailAddress`, `Money` en centimes) : immuables, auto-validés au
  constructeur, jamais une string nue qui circule.
- La **factory nomme l'intention** (`Company.declare()`, pas `new Company()`) et
  refuse un état initial invalide.

**Référence à suivre :** `src/lafoliecoffee/account/` — `Company.declare()`, ~11 value
objects, et `create-company.handler` qui construit l'agrégat et le passe au port.

⚠️ **Ce paragraphe a affirmé le contraire jusqu'au 2026-09-03.** Il disait que
les _updates_ d'`account` et « **tout** `subscriptions` / `orders` » écrivaient
encore en CRUD. C'était vrai quand il a été écrit, et il a survécu à ce qui l'a
périmé : `SubscriptionRepository` fait `load`/`save` sur l'agrégat, `orders`
prend l'agrégat en `place()`, et le statut, les termes et le KBIS d'une société
passent tous par des méthodes de `Company`. Une consigne fausse dans le document
qui fait autorité coûte plus qu'une absence de consigne — elle envoie rembourser
une dette au mauvais endroit.

**Ce qui reste vraiment**, et c'est court : rien dans `account`. Ce qui a été
rendu au domaine le 2026-09-03 — `DeliveryAddressBook` (l'adresse par défaut) et
`KbisDeposit` (un nouveau fichier n'est jamais certifié) — l'a été en rendant
chaque règle **structurelle** plutôt qu'appliquée : le carnet porte un
`defaultId` unique, le dépôt neuf n'a pas de champ de certification à remettre à
zéro. C'est le geste à copier, pas la simple bascule vers `load`/`save`.

**Les écritures nues qui restent sont justifiées, et leur justification est
écrite au-dessus d'elles.** `OrderRepository.markPaid` /
`markPaymentFailed` sont des projections d'événement Stripe, idempotentes et
conditionnées en base ; `markHandedOver` ferme une course entre deux comptoirs.
Une load→save y perdrait l'atomicité pour zéro invariant de plus. Ne pas les
« corriger » : les lire.

**Où NE PAS mettre d'agrégat :** un contexte de **config sans transition ni
invariant** (`platform-settings`, `pickup-addresses`, `delivery-zones`,
`staff-users`) reste un CRUD honnête sur `Payload`↔`View`. Forcer un agrégat là
serait de la cérémonie. La question de tri : _« existe-t-il une règle qui peut
refuser cette écriture ? »_ — si oui, agrégat ; sinon, CRUD.

### 3.2 Contexte de requête : temps, identifiants, traçabilité

Les effets « ambiants » (temps, aléa, ids, corrélation) passent par **un contexte
de requête unique**, jamais lus au leaf. Primitives cross-cutting en `infra/`,
valables pour **tous** les backends.

- **Un `RequestContext` par requête** — `{ now, traceId, actor }`, posé par un
  **middleware d'ingress** dans un **AsyncLocalStorage** (CLS). Pas de provider Nest
  `request-scoped` (coût DI). **Un seul `now` par requête**, gelé : deux `new Date()`
  dans un même handler dériveraient de quelques ms.
- **Port `Clock`** (`now(): Instant`, lit le contexte) — le domaine et l'application
  dépendent de l'**abstraction** (DIP). **`new Date()` / `Date.now()` interdits hors de
  l'adaptateur `Clock`.** `FixedClock` en test → logique temporelle déterministe.
  🔴 **`lint:clock-port` le tient depuis le 2026-09-03** — avant, c'était de la
  prose, et quatre sites de temps métier lisaient le mur. La porte couvre aussi
  `Math.random()` ; ses huit dérogations (adaptateur, ingress, sondes de latence,
  log, cache de jeton) portent chacune sa raison écrite.
- **Port `IdGenerator` (ULID)** — triable par le temps. **`Math.random()` / `Date.now()`
  interdits pour fabriquer un identifiant** (non-déterministe **et** risque de collision).
- **Temps métier = autorité du `Clock` backend.** Un temps **propagé** (gateway
  `x-lfc-request-time`) ne sert **qu'à l'observabilité** (latence) — **jamais** à écrire
  du métier (dérive d'horloges + spoof).
- **Traçabilité = W3C `traceparent`** (OpenTelemetry-ready), généré/propagé par la
  **gateway** (même mécanisme que `x-lfc-client-ip`). Le `traceId` du contexte
  s'auto-injecte dans les **logs structurés**, l'**enveloppe d'erreur** (`AppErrorFilter`
  → `requestId` renvoyé au client) et, le cas échéant, le **journal d'événements**.

> Ces primitives sont un **socle**, pas une option : la logique temporelle (expirations,
> fenêtres, cohortes) est intestable sans `Clock`, et l'observabilité inexistante sans
> `traceId`.
>
> ⚠️ Ce paragraphe désignait `Company.activate` et les numéros de commande comme
> la dette à rebrancher. **Elle l'est** : `activate(activatedAt: Date, …)` prend
> son instant en paramètre, et la porte ne trouve plus rien. Ce qui restait
> vraiment, et qu'aucune de ces deux citations ne nommait, était ailleurs — la
> **tarification**, c'est-à-dire l'endroit où se tromper coûte le plus. Une
> consigne qui pointe la mauvaise dette envoie rembourser au mauvais endroit.

---

## 4. CQRS

**Les écritures mutent, les lectures ne mutent jamais.** Une commande retourne
`void` ou un identifiant — **jamais** un modèle de lecture ; le client relit
ensuite. Une requête de lecture n'écrit rien, pas même un compteur. Pas d'appel
croisé entre un handler d'écriture et un handler de lecture : ils se partagent le
domaine ou les ports, pas leurs services.

**Les deux backends utilisent le bus `@nestjs/cqrs`.** Seule **l'organisation des
fichiers diverge** — divergence assumée, notée ici pour qu'elle ne soit pas
« corrigée » par mégarde.

### 🔴 Un contrôleur n'injecte QUE des bus

`CommandBus` et `QueryBus`, rien d'autre. Ni service applicatif, ni dépôt, **ni
port de lecture** — un `*Reader` est un contournement au même titre qu'un
`*Repository`.

Ce qui compte n'est pas la nature du port, c'est que **la lecture ait un nom et
un handler**. Une route qui appelle `repo.list()` en direct n'a pas de cas
d'usage nommé : elle ne se teste qu'à travers HTTP, elle ne se réutilise pas,
elle ne se journalise pas si elle devient une écriture, et le prochain qui aura
besoin de la même lecture la réécrira.

La règle était déjà là, en incise. Elle est enfreinte **six fois** — c'est
précisément ce qu'une règle en incise devient. `lint:controller-buses` la tient
désormais : les fichiers déjà corrigés échouent au premier retour en arrière,
les autres sont **comptés et affichés** à chaque exécution, comme
`lint:code-language`. La dette ne peut que décroître.

⚠️ La règle vise les **contrôleurs**. Un service applicatif injecte des ports :
c'est son travail.

### B2B platform — bus `@nestjs/cqrs`, fichiers command/handler séparés

Une intention = une classe `Command`/`Query` + **un** handler dédié. Les
contrôleurs n'appellent que les bus, en `execute<Command, Result>()` typé.

```
src/account/application/
├── commands/
│   ├── create-company.command.ts
│   ├── create-company.handler.ts
│   └── __tests__/create-company.handler.spec.ts
└── queries/
    ├── get-my-account.query.ts
    └── get-my-account.handler.ts
```

- Un handler fait **une** chose. S'il grossit, on extrait un service de domaine
  ou un helper pur — on n'y ajoute pas de branche.
- Le handler dépend de ports, jamais de `PrismaService`.

**`src/account/` est le contexte de référence** : c'est le premier écrit sous ces
règles, et il montre les quatre couches, le bus, les ports côté domaine avec leurs
adaptateurs Prisma, les erreurs par catégorie et les tests aux trois niveaux.
Le lire avant d'ouvrir un nouveau contexte.

### PIM — bus `@nestjs/cqrs`, command + handler **colocalisés par cas**

Le PIM utilise le **même bus**, mais **un fichier par cas** qui colocalise la classe
`Command`/`Query` **et** son handler (au lieu des deux fichiers séparés du B2B) :

```
src/catalogue/application/
├── create-product.ts           # CreateProductCommand + CreateProductHandler
├── update-product-identity.ts  # …Command + …Handler
├── list-products.ts            # ListProductsQuery + ListProductsHandler
├── product-support.ts          # gardes/helpers PARTAGÉS par plusieurs cas
└── __tests__/product-handlers.spec.ts
```

- **Un cas = un fichier = command (ou query) + son handler.** La logique commune à
  plusieurs cas (gardes d'existence, dérivations pures) va dans un `*-support.ts`,
  jamais dupliquée.
- Un handler fait **une** chose ; s'il grossit, on extrait un helper pur, pas une
  branche. Il dépend de ports (jamais de `PrismaService`) ; l'id est assigné par la
  commande (R1), pas par la base.
- **On ne migre pas le B2B** vers le style colocalisé, et on n'introduit pas les
  fichiers séparés dans le PIM. Contextes de référence : `catalogue/` et `commerce/`.

---

## 5. Tests — colocalisés, complets, anti-régression

### Emplacement

Les tests vivent dans un dossier `__tests__/` **au même niveau que le code
testé** — pas de dossier `test/` central, pas de `*.spec.ts` à côté du source.

```
src/catalogue/domain/value-objects/sku.value-object.ts
src/catalogue/domain/value-objects/__tests__/sku.value-object.spec.ts

src/orders/application/commands/place-order.handler.ts
src/orders/application/commands/__tests__/place-order.handler.spec.ts
```

Seule exception : les e2e HTTP, qui traversent l'app entière et n'appartiennent à
aucun module — ils restent dans `test/*.e2e-spec.ts` à la racine de l'app.

`pnpm gate tests-colocated` le tient, sur `apps/lfd-api/src` **et lui seul** :
les frontends prescrivent l'inverse (« un spec par NOUVEAU composant,
colocalisé »), et un dossier par composant y rend déjà visible ce qui est testé.
La raison de la règle côté backend est la même que celle de leur exception : on
doit voir en ouvrant `src/` **ce qui est éprouvé et ce qui ne l'est pas**.

### Les trois niveaux, tous obligatoires

1. **Unitaire domaine** — value objects, entités, services purs. Aucun Nest,
   aucun mock : on instancie et on assert, y compris les cas de refus (invariant
   violé, donnée mal formée).
2. **Unitaire application** — handlers / commands services avec **ports mockés**
   (des objets qui implémentent l'interface, pas `jest.mock` d'un module). On
   teste l'orchestration : ce qui est appelé, dans quel ordre, ce qui est refusé.
3. **E2E HTTP** — `supertest` sur le module Nest complet contre un **Postgres
   local jetable** (`pnpm dev:infra`, conteneur `lfd-dev-postgres` port 5433),
   migrations Prisma appliquées, base **remise à zéro par suite**. Les e2e
   traversent le vrai SQL : contraintes, transactions, et surtout **le mur
   tenant** (un client d'une company ne voit rien de l'autre — ça ne se teste
   qu'ici). `--runInBand` obligatoire, chaque suite est indépendante et rejouable.

Interdit : un e2e avec `PrismaService` stubbé — il ne prouve rien sur le schéma.

### Lancer les tests depuis l'IDE

Un clic droit « Run » sur un fichier de test ne passe **pas** par le script npm.
Deux réglages lui manquent, et leurs pannes ne ressemblent pas à leur cause :

| Manque                      | Symptôme                                                                                                                                                                                                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--experimental-vm-modules` | `SyntaxError: Unexpected token 'export'` dans `jose` — la suite meurt avant le premier test                                                                                                                                              |
| suites en parallèle         | des dizaines d'échecs, quelques rescapés : les suites partagent la base jetable et se tronquent mutuellement, donc un staff semé par l'une n'existe plus quand l'autre l'interroge, et le mur refuse (403 légitime, utilisateur disparu) |

Les deux sont réglés dans le dépôt, à l'endroit qui couvre TOUS les runners :
`maxWorkers: 1` dans `apps/lfd-api/jest.config.cjs`, et le drapeau ESM dans le
gabarit `.run/_template Jest.run.xml` dont hérite toute configuration créée par
clic droit. Rien à faire côté poste — sauf supprimer les configurations Jest
créées AVANT ce gabarit, qui ne l'ont pas hérité.

### Le harnais e2e (B2B — en place)

```bash
pnpm dev:infra                                          # racine : Postgres de dev
pnpm --filter lfd-api db:test:setup     # crée + migre lfc_b2b_test
pnpm --filter lfd-api test
```

`test/e2e-harness.ts` boote l'`AppModule` entier (guard global + filtre
d'erreurs de `main.ts`) devant la base jetable. Le schéma de l'URL choisit le
transport côté `PrismaService` — `prisma+postgres://` → Accelerate (prod/dev),
`postgresql://` → adapter `pg` (tests) — donc les e2e exercent le **vrai**
client, les vraies migrations et les vraies contraintes.

> ⚠️ **Plus vrai depuis le 2026-09-19** (relu le 2026-10-04 dans
> `prisma.service.ts`) : Accelerate a été quitté en production, et la branche
> retirée le 2026-09-22. Il n'y a plus qu'un transport, l'adaptateur `pg` vers
> le pooler Postgres, en prod, en dev et en e2e ; `AppConfig` refuse au
> démarrage une URL `prisma+postgres://`.

- La **seule** frontière doublée est la vérification de signature Auth0 (tenant
  distant + clés privées, et ce n'est pas ce qu'un e2e éprouve). Le double est
  trivial : **le jeton porteur EST le `sub`**, et un jeton préfixé `invalid`
  simule une signature refusée. Tout le reste du cycle d'accès se joue en base.
- `ctx.reset()` tronque les tables **lues dans le catalogue Postgres**, pas une
  liste écrite en dur : un modèle ajouté au schéma est nettoyé automatiquement.
- Si la base manque ou n'est pas migrée, `bootstrapE2e()` échoue **tôt** avec les
  deux commandes à lancer — un e2e ne peut pas passer sans base réelle.
- `test/factories.ts` écrit encore par Prisma faute d'agrégat de domaine côté
  commerce : dette explicitement notée dans le fichier, à basculer sur les
  factories du domaine dès que les entités existent.

**Le PIM a le même harnais, et il est fourni** : 32 fichiers `test/pim-*.e2e-spec.ts`
(compté le 2026-11-18), sur le vrai Postgres jetable — cycle de vie d'une fiche,
allergènes, révisions, matrice de canaux, atomicité du journal, mur d'accès,
localisation, taux, contextes de vente. Trois autres e2e le traversent depuis le
B2B (`catalog-ingest`, `catalog-parity`, `admin-catalog`).

⚠️ Cette phrase disait le contraire jusqu'au 2026-09-02 — « son unique e2e est un
smoke test à Prisma stubbé ». C'était vrai quand elle a été écrite, et elle a
survécu à ce qui l'a périmée. Une consigne fausse dans le document qui fait
autorité coûte plus qu'une absence de consigne : on ne teste pas ce qu'on croit
déjà intestable.

### Anti-régression

Tout bug corrigé ship avec **un test qui échouait avant le correctif**, nommé
d'après le symptôme et commenté d'une ligne rappelant le bug d'origine. Un
correctif sans test de non-régression n'est pas un correctif.

```ts
/**
 * Régression : le mur `company_id` manquait sur le `count` de la pagination,
 * qui remontait donc le total de TOUTES les companies (fix 2026-07-xx).
 */
it("ne compte que les commandes de la company du demandeur", async () => { … });
```

### Données de test

Construites par les **factories / constructeurs du domaine**, jamais par un
`INSERT` brut ni un `prisma.x.create` qui contournerait les invariants. Une
donnée de test impossible à produire par le domaine est une donnée que la prod ne
verra jamais — le test ne prouve alors rien.

Ne jamais committer de test qui échoue, ni de test `skip` sans TODO daté.

#### 🔴 Aucune date absolue dans une fixture

Une date écrite en dur (`"2026-08-15T09:00:00.000Z"`) dans une donnée de test
est une **bombe à retardement** : le test est vert jusqu'au jour où le calendrier
franchit un seuil, puis rouge sans qu'une ligne de code ait bougé. Ce jour-là,
rien dans le diff n'explique la panne — et on cherche le bug dans le produit.

Ce n'est pas une hypothèse. Le 2026-08-29, `cockpit` et `recompute` sont passées
au rouge d'elles-mêmes : elles semaient une commande au 2026-08-15 et attendaient
le coup `lock_in`. La fenêtre de momentum fait 14 jours glissants ; la date en est
sortie pendant la nuit, le lead est devenu `dormant`, et le coup attendu est
devenu `win_back`. Deux suites vertes la veille, rouges le matin, sur du code
inchangé.

**La règle** : une fixture dit une INTENTION relative à maintenant, jamais un
jour du calendrier. Le harnais e2e expose `daysAgo(n)` pour ça.

```ts
// ❌ « le 15 août » — vrai pendant deux semaines, faux ensuite
await seed("order.placed", "u_hot", "2026-08-15T09:00:00.000Z", { … });

// ✅ « il a commandé récemment » — vrai tous les jours
const HOT_LAST_ORDER = daysAgo(5);
await seed("order.placed", "u_hot", HOT_LAST_ORDER, { … });
expect(view).toMatchObject({ lastOrderAt: HOT_LAST_ORDER });
```

Une assertion sur la date vise **la même constante** que la fixture : les deux ne
peuvent alors plus diverger.

**La seule exception**, et elle est étroite : quand les dates sont le SUJET du
test et ne sont comparées qu'**entre elles** — un chevauchement de deux fenêtres
de validité tarifaire, un tri chronologique. Le critère est simple : _le code
testé compare-t-il cette date à l'horloge ?_ Si oui, elle doit être relative. Si
elle n'est comparée qu'à une autre date de la fixture, elle peut rester absolue.

⚠️ Attention au cas mixte : une fenêtre de validité écrite en absolu devient
piégeuse dès que le test vérifie aussi qu'elle est **active maintenant**. C'est
la même bombe, déguisée en donnée métier.

---

## 6. Qualité de code

- **Zéro `any`, zéro `as unknown as T`, zéro `@ts-ignore`, zéro
  `eslint-disable`.** `pnpm gate no-type-escapes` tient les trois derniers
  depuis le 2026-09-03 — le premier l'était déjà par ESLint. Directives : zéro,
  partout. `as unknown as` : **deux fichiers** (quinze jusqu'au 2026-09-27, seize jusqu'au 2026-09-18), tous des tests, comptés et
  affichés ; un fichier hors liste qui en gagne un échoue, un fichier nettoyé
  qui reste inscrit échoue aussi. Un cast compte **plus** dans un test que dans
  du code de production : c'est lui qui laisse un doublé dériver du port qu'il
  prétend jouer, sans que rien ne rougisse. Si les types résistent, le modèle est faux — on corrige le
  modèle. Les règles correspondantes sont en `error` dans les deux backends
  (`no-explicit-any`, `no-floating-promises`, `no-unsafe-argument` durcies le
  2026-07-30 : les deux bases étaient déjà propres, la dette de départ est donc
  **nulle**). Si une dette apparaît un jour, elle s'inventorie dans
  `documentation/todos/` — on ne l'étend jamais, et un fichier touché est un
  fichier nettoyé.
- **Petites unités** : fonctions ≲40 lignes, fichiers ≲300 lignes.
- **`readonly` par défaut** sur les champs et les propriétés d'interface ;
  `exactOptionalPropertyTypes` est actif dans tout le monorepo (`{a?: T}` n'est
  pas `{a: T | undefined}` — écrire `?: T | undefined` quand les deux sont voulus).
- **Imports relatifs avec l'extension `.js`** (NodeNext / ESM). Les backends sont
  en `"type": "module"`.
- **Pas de nombre magique**, pas de chaîne de statut en dur : constante nommée ou
  enum du domaine.
- Signaler tout code existant qui viole ces règles : le corriger dans le scope ou
  ouvrir une entrée TODO — **jamais prolonger la violation**.

Quand il y a un doute : la solution ennuyeuse, explicite et bien typée gagne
contre la solution astucieuse.

### Versions partagées — le catalogue pnpm, et rien d'autre

Toute dépendance que **plusieurs** paquets utilisent, ou dont un décalage se
paierait au démarrage plutôt qu'à la compilation, vit dans le `catalog:` de
`pnpm-workspace.yaml`. Les `package.json` écrivent `"catalog:"` — jamais une
plage. Un bump se fait alors sur une ligne, une fois, pour tout le dépôt.

La règle est **vérifiée**, pas espérée : `pnpm gate catalog-shared-deps`
échoue dès qu'un paquet déclaré par deux manifestes porte une plage au lieu de
`catalog:`. Pin **exact** dans le catalogue : on adopte une version, on ne la
subit pas.

Deux exceptions, toutes deux volontaires :

- **Les `peerDependencies` restent des plages.** Un pair annonce une
  compatibilité aux consommateurs ; l'épingler exact la transformerait en
  exigence. Les libs (`@lfd/b2b-ui`, `@lfd/catalog-ui`) gardent donc
  `^22.0.0` en pair — mais prennent la version du catalogue en
  `devDependencies`, pour se compiler contre ce que les apps exécutent.
- **Un paquet à consommateur unique n'y va pas** (`helmet`, `stripe`, `jose`,
  `pg`, `@capacitor/*`…). Une entrée pour un seul lecteur n'aligne rien.

**TypeScript reste en 6.x, délibérément.** 7.0 est le port Go et ne ship
aucune API programmatique (annoncée pour 7.1) : `nest build`, ts-jest et les
règles ESLint type-aware appellent tous `createProgram()` et ne tournent pas
dessus. 6.0 est la dernière version JavaScript ; elle refuse déjà ce que 7.0
supprimera (`baseUrl`, `moduleResolution: node10`, `target: es5`,
`downlevelIteration`) et son défaut `types: []` oblige à déclarer les
globales — c'est voulu, pas à contourner avec `ignoreDeprecations`.

---

## 7. Déploiement — contrat minimal

- **Tout backend déployé expose un `GET /health` public** (`@Public()`, sans
  jeton). C'est une **liveness** : elle signale seulement que le process a booté
  et route. Elle sert aux **probes** de l'orchestrateur (Cloudflare Containers) et
  au **canary** de déploiement. Un backend sans `/health` n'est pas déployable.
- La **readiness** (disponibilité DB, dépendances) est un endpoint **distinct**,
  volontairement découplé : un hoquet Postgres ne doit **pas** faire tuer le
  container via la liveness.

> Le reste du contrat de déploiement (origine stable, backends sans état,
> passerelle et son routage) vit dans
> [`documentation/ci-cd/architecture-deploiement.md`](documentation/ci-cd/architecture-deploiement.md).

---

## 8. Documentation et JSDoc — en français

**Tout ce qui s'écrit en prose s'écrit en français** : JSDoc, commentaires,
documentation, messages d'erreur destinés à l'utilisateur, messages de commit.
Le code (identifiants, types, noms de fichiers) reste en anglais.

### Le lexique

Le dépôt a dérivé : `emplacement`, `tva`, `palier`, et une centaine de types
mixtes du genre `BoutiqueChannels { emporter, surPlace }` — un nom anglais avec
des membres français. L'audit chiffré et le plan de sortie sont dans
[`documentation/langue-du-code.md`](documentation/langue-du-code.md) ; voici les
mots à employer :

| Français    | Anglais    | Français        | Anglais     |
| ----------- | ---------- | --------------- | ----------- |
| emplacement | `location` | gabarit         | `template`  |
| taux de TVA | `vatRate`  | conditionnement | `packaging` |
| tarif       | `pricing`  | boutique        | `shop`      |
| palier      | `tier`     | à emporter      | `takeaway`  |
| remise      | `discount` | sur place       | `eatIn`     |
| retrait     | `pickup`   | livraison       | `delivery`  |

🔴 **« Remise » ne désigne QUE la réduction de prix** (décidé le 2026-09-12). Le
geste de tendre la marchandise s'appelait « remise » dans toute la prose du
dépôt ; il s'appelle désormais **retrait**, et `handover` en anglais.

Ce mot-là se paie d'une ambiguïté, et elle est **assumée plutôt que subie** :

| Français               | Anglais    | Ce que c'est                                                                    |
| ---------------------- | ---------- | ------------------------------------------------------------------------------- |
| retrait (le **mode**)  | `pickup`   | le client vient chercher, par opposition à la livraison                         |
| retrait (le **geste**) | `handover` | l'instant où la marchandise change de mains — au comptoir **ou** chez le client |

Le français a un mot pour deux notions ; l'anglais en a deux. C'est le sens de
la circulation qui compte : **du français vers l'anglais, on choisit**, et le
contexte tranche sans effort (un mode d'acheminement n'est pas un instant). De
l'anglais vers le français, les deux se disent « retrait » et personne ne s'y
trompe, parce qu'un retrait se fait toujours au terme d'un retrait.

L'alternative — inventer un troisième mot français pour le geste — aurait
coûté plus cher : elle aurait obligé à l'apprendre, alors que « retrait » est
déjà ce que dit l'équipe au comptoir.

⚠️ Les identifiants, eux, disaient **déjà** `handover` (`HandoverQueue`,
`handedOverVia`, `OrderHandoverView`) : c'est la prose française qui était en
retard sur le code, pas l'inverse. Et les deux dossiers de migration
`*_remise_en_livraison` / `*_remise_au_fournil` ne se renomment pas — une valeur
n'est pas un nom, voir la troisième exception ci-dessous.

**Trois exceptions, écrites plutôt que tues** — une exception nommée ne dérive
pas, une exception tacite si :

- **`mercuriale` reste en français.** Ce n'est ni un `priceList`, ni un
  `catalog`, ni un `quote` : le traduire par approximation ferait perdre ce que
  le mot dit, et le DDD demande de garder la langue du métier quand elle est
  précise.
- **Le front reste en français** dans ses LIBELLÉS : ils s'adressent à des
  humains francophones. Ses identifiants, eux, suivent la règle.
- **Une VALEUR de donnée n'est pas un nom.** Les faits passés `tax_regime.*`
  portent encore leur `tag` (`"tva-5-5"`, cf.
  `packages/contracts/src/journal-facts/tax-regime-retired.ts`) : le champ a
  quitté le domaine, la valeur reste celle qui a été écrite. Même règle pour les clés
  d'un `jsonb`, les valeurs d'enum Postgres et les noms de dossiers de
  migration. Les renommer est une **migration**, pas un renommage — et elle se
  fait en trois déploiements (`documentation/ci-cd/pipelines.md`).
- **Les valeurs du journal font exception à l'exception.** `category.tva_changed`
  a été renommé `product_category.vat_changed` le 2026-08-25, avec `tax_rate.*`
  → `vat_rate.*`, par migration de données. Un fait mal nommé ne vieillit pas
  bien : la seule alternative était d'apprendre deux orthographes à chaque
  lecteur, pour toujours. Réécrire une graphie n'altère ni le fait, ni le sujet,
  ni la charge — c'est une traduction, pas une falsification.

`pnpm gate code-language` tient la ligne : les dossiers drainés échouent au
premier mot français, le reste est compté et affiché à chaque exécution.

### JSDoc

JSDoc obligatoire sur toute **frontière** : classe exportée, méthode publique,
port, value object, type exporté, endpoint, migration non triviale.

Le JSDoc explique **pourquoi**, jamais **quoi** — si le commentaire paraphrase la
signature, il ne sert à rien et on l'enlève.

#### 🔴 Une justification qui parle d'AILLEURS porte sa date

Un commentaire qui affirme un fait sur **du code voisin** — « la fonction X
refuse Y », « aucun appelant ne fait Z », « il y en a trois » — est une
justification, pas une description. Il porte donc la date à laquelle ce fait a
été **ouvert et vérifié** :

```ts
// `ladderAsRule` n'est appelé par AUCUN lecteur : les quatre appelants
// convertissent chacun (vérifié le 2026-09-08).
```

**Ce n'est pas de la coquetterie, c'est le seul commentaire dangereux.** Une
phrase fausse qui _décrit_ la fonction qu'elle surplombe se démasque en la
lisant. Une phrase fausse qui _justifie_ un mécanisme par l'état d'un autre
fichier ne se démasque jamais : elle fait **garder ce mécanisme pour une raison
qui n'existe pas**, et défendre l'inverse le jour où quelqu'un propose de le
simplifier.

Le 2026-09-08, un JSDoc affirmait qu'une mercuriale « peut être posée en
`alter` » et s'en servait pour justifier un détour par `resolvePrice`. C'était
faux **depuis le premier commit** qui a permis d'écrire une règle. Personne
n'aurait pu le voir sans ouvrir un second fichier — c'est-à-dire sans faire
exactement ce que la date invite à refaire.

La date ne rend pas la phrase vraie. Elle dit **jusqu'où on a regardé**, et
donne au lecteur suivant le droit de ne pas la croire.

⚠️ Réservé aux affirmations **porteuses** — celles qui justifient de garder,
d'écarter ou de dupliquer quelque chose. Dater une description rendrait le
signal illisible, ce qui est la façon habituelle de tuer une convention.

```ts
/**
 * Résout le client local à partir du `sub` Auth0 et construit son `Principal`.
 *
 * La base est **autoritaire** : le token n'atteste que l'identité du sujet, tandis
 * que `company_id`, rôle et statut sont relus en base à chaque requête. Un compte
 * désactivé est donc bloqué immédiatement, sans attendre l'expiration du token,
 * et aucun claim forgé ne peut élargir la portée.
 *
 * @throws {UnknownAccountError} le `sub` n'est rattaché à aucun client.
 * @throws {InactiveAccountError} le compte existe mais n'est pas actif.
 */
```

Pas de JSDoc sur les fonctions privées évidentes ; un commentaire de ligne suffit
quand il désamorce une surprise (un port décalé, un contournement, un ordre
d'appel qui compte).

#### 🔴 Un commentaire dit la règle au présent ; l'histoire est dans git

Décidé par Hugo le 2026-11-10. Un commentaire décrit **ce qui est vrai
aujourd'hui** et **pourquoi**, pas le chemin qui y a mené. « Jusqu'au
2026-09-12 c'était X, corrigé le Y parce que Z » se lit une fois, puis
s'accumule : le code devient un journal de bord, et le lecteur doit trier ce
qui tient encore de ce qui ne tient plus. La même règle que pour la
documentation — un plan fini devient une doc d'état au présent — vaut pour
les commentaires.

- **Écrire** : la règle, sa raison, et ce qu'elle empêche. Une décision de
  Hugo se cite par sa date (« décidé par Hugo le 2026-11-10 ») : c'est une
  source, pas une histoire.
- **Ne pas écrire** : l'ancien comportement, la date d'une correction, le
  numéro du lot qui l'a apportée, « ce commentaire disait le contraire ». Le
  message du commit et `git log -p` les gardent.
- **Une exception étroite** : un bug corrigé garde **une ligne** qui nomme le
  symptôme d'origine sur son test de régression (§5, « Anti-régression ») — et
  là seulement. Dans le code testé, le commentaire dit la règle.
- **Un renvoi** pointe une doc d'état (`modifier-une-commande.md`, § 2.3),
  jamais un plan, qui disparaîtra ; mieux encore, le commentaire dit la règle
  lui-même et le renvoi n'est qu'un complément. Le 2026-11-10, plus de deux
  cent trente commentaires ont dû être repointés parce que des plans finis
  avaient été retirés.
- **La justification datée** (ci-dessus) reste : elle dit jusqu'où on a
  vérifié un fait sur du code voisin. Elle n'est pas une histoire.
- **Un fichier touché est un fichier nettoyé** : un commentaire historique
  qu'on croise en modifiant le code se réécrit au présent dans le même
  commit. On ne lance pas de grand ménage d'un bloc : il se fait au fil des
  chantiers.

### Documentation

- **L'index fait foi** : [`documentation/README.md`](documentation/README.md) liste
  tous les docs, par projet, avec leur **état réel** (implémenté / partiel /
  doc-first). Un doc créé sans sa ligne d'index est un doc que personne ne
  retrouvera.
- Docs d'architecture et décisions → `documentation/<projet>/` — `b2b/`,
  `pim/`, `ops/`, `ci-cd/`. La racine ne porte que l'index et le plan de release courant.
- TODO / roadmaps / inventaires de dette → `documentation/todos/`.
  **Exception : un sujet qui a son dossier y garde ses TODO** (`todo-*.md`).
  C'est le cas de `comptabilite/`, et de `commandes/` depuis le 2026-09-17
  (Hugo : « tous les documents et todos de commande vont dans `order/` » ; le
  dossier s'appelle `commandes/` depuis le 2026-10-13, et l'annulation y a son
  sous-dossier `annulation/`) — plans compris, même quand ils touchent la
  boutique.
- Un doc technique **ship dans le même commit que le code** qu'il décrit, ou dans
  un commit `docs:` immédiatement suivant. Jamais de doc obsolète : si un
  changement invalide une phrase, on corrige la phrase.
- Diagramme **Mermaid** pour tout flux non trivial (séquence d'auth,
  commande → production, cycle d'onboarding).
- Un doc décrit l'**état réel** du code. Ce qui est décidé mais pas implémenté est
  marqué explicitement comme tel.

---

## 9. Commits

- **Atomiques et conventionnels** : `feat(scope)`, `fix(scope)`, `refactor(scope)`,
  `test(scope)`, `docs(scope)`, `build(scope)`. Un seul sujet par commit — on ne
  regroupe pas des changements sans rapport.
- Le message dit **pourquoi**, en français. Le diff dit déjà quoi.
- Committer localement ; **ne pas pousser** sans demande explicite.
- Lint sur les fichiers modifiés **avant** de committer.

---

## 9 bis. Les sous-agents — quand les invoquer SANS qu'on le demande

Ces dix-là vivent dans `.claude/agents/`. **Rien ne les déclenche tout seul** :
un agent est invoqué par l'assistant, jamais par un hook ni par un événement.
Cette section est donc l'automatisation — la règle qui fait qu'on n'a pas à les
réclamer.

| Agent                            | Déclencheur — invoquer d'office                                                                                                                                        | Ne PAS invoquer                                                                                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`cerberus-le-portier`**        | avant tout commit d'une tranche de travail, et **toujours** avant un push. En tâche de fond, pendant qu'on continue.                                                   | pour une correction d'une ligne dont la porte concernée vient de passer                                                                                                       |
| **`lecteur-de-migrations`**      | dès qu'une migration Prisma est ajoutée, **et** avant toute promotion vers `main`                                                                                      | quand `git diff origin/main -- apps/lfd-api/prisma/migrations` est vide                                                                                                       |
| **`auditeur-de-justifications`** | après une bascule qui change une UNITÉ, un nommage ou une frontière (un champ renommé, un paquet déplacé, un filtre de déploiement touché)                             | sur un diff qui n'ajoute que du code neuf — il n'y a pas encore de justification à périmer                                                                                    |
| **`Explore`**                    | quand la question est « où ça vit » et qu'on ne le sait pas déjà                                                                                                       | quand on connaît le fichier : lire coûte moins qu'un agent                                                                                                                    |
| **`brutus-tester`**              | après une fonctionnalité, **un module par instance et plusieurs en parallèle**                                                                                         | sur du code qui ne porte encore aucun invariant écrit — il n'y aurait rien à éprouver                                                                                         |
| **`sonic-unit-tester`**          | sur du code **feuille** que rien ne traverse — fonction pure, value object, mapper, garde. **Un fichier par instance, par dizaines.**                                  | dès qu'il faudrait un double pour tester : c'est `brutus-tester` qu'il faut                                                                                                   |
| **`batisseur`**                  | une tranche de **backend** dont la conception est déjà tranchée dans un document — un lot par instance                                                                 | tant que le plan n'existe pas : il bâtit, il ne conçoit pas                                                                                                                   |
| **`pablo`**                      | la même chose côté **Angular** — fold-ng d'abord, et il sait que `tsc` ne voit pas les gabarits                                                                        | pour du backend : les conventions n'ont rien à voir                                                                                                                           |
| **`vitruve`**                    | un plan qui touche **l'argent**, une **migration de données**, une **frontière de sécurité**, ou qui finira dans un **runbook** — AVANT Hugo, voir la règle ci-dessous | sur les autres plans : on vérifie soi-même ses affirmations, c'est moins cher. Ni sur un plan d'une tranche déjà bâtie : il contredit une conception, il n'audite pas du code |

### La règle qui rend `cerberus-le-portier` non négociable

**Ne jamais écrire « c'est vert » sans avoir lancé `pnpm test` à la RACINE.**

`pnpm --filter lfd-api test` et les tests d'un front ne couvrent pas
`packages/**`. Le 2026-08-31, ce raccourci a coûté un déploiement complet : une
fixture de `@lfd/b2b-ui` portait un prix en centimes dans un champ devenu
millicentimes, la CI l'a vu, les trois workflows de déploiement se sont arrêtés.

Corollaire : un succès **mis en cache par turbo** ne prouve rien. Chercher
`cache miss, executing` sur le paquet touché avant de conclure.

### Paralléliser, et pourquoi ça décharge

Un sous-agent travaille dans **son propre contexte** : ce qu'il lit ne coûte
rien à l'orchestrateur, qui ne paie que le rapport final. Deux conséquences
pratiques :

- **la taille du rapport est le seul levier** — d'où le format court imposé à
  chacun d'eux, et l'interdiction de recracher les fichiers lus ;
- **plusieurs instances se lancent dans UN SEUL message**, pas l'une après
  l'autre. `brutus-tester` est fait pour ça : un module par instance, et deux
  instances n'écrivent jamais dans les mêmes fichiers.

Aucun d'eux ne commite, sauf `lfd-worker`. Des agents parallèles se
disputeraient l'index git — ils écrivent, quelqu'un d'autre commite.

### Quand `vitruve` est obligatoire, et quand il coûte plus qu'il ne rend

**Un plan ne se soumet pas à Hugo avant d'avoir été contredit — quand se
tromper coûte cher.**

La règle a d'abord été écrite sans réserve, et elle s'est mise à coûter. Un
contradicteur, c'est quelques minutes plus un aller-retour de lecture, à chaque
document. Sur un plan court qui décrit un mécanisme qu'on vient d'écrire
soi-même, il rend les objections qu'on aurait trouvées en vérifiant ses propres
affirmations. Le prix se paie tous les jours ; le gain, lui, est concentré sur
quelques documents.

**`vitruve` d'office** dès qu'une des quatre est vraie :

- le plan touche à **l'argent** — prix, TVA, prélèvement, facturation ;
- il porte une **migration de données** — une bascule, un renommage de valeur,
  une colonne resserrée ;
- il déplace une **frontière de sécurité** — le mur tenant, la résolution
  d'accès, un périmètre de permissions ;
- une de ses phrases finira dans un **runbook**, c'est-à-dire à l'endroit qu'on
  lit sous pression.

**Sinon, la vérification remplace la contradiction.** Avant de soumettre, on
rouvre chaque affirmation que le plan fait de l'existant — un compte, un nom de
fichier, une convention supposée tenue — et on la confronte au dépôt. C'est là
qu'est la racine, pas dans l'absence de relecteur : le 2026-08-31, le chantier
« référentiel allergènes » a produit un plan qui portait, en une seule journée,
un compte faux recopié d'un commentaire périmé (29 codes au lieu de 30), du SQL
qui ne compilait pas (`$` au lieu de `$$`), un verrou troué par la sémantique de
`NULL` (`<>` sur une colonne nullable), une promesse d'immuabilité que son
propre mécanisme ne tenait pas (`archived_at`), et une justification d'ordre de
démontage tout simplement fausse. **Cinq des six se voyaient en ouvrant un
fichier.** Elles ont été trouvées après validation humaine, chacune a coûté un
aller-retour, et deux ont failli être écrites dans un runbook.

L'artefact le plus faible d'un chantier reste le plan : écrit en premier, vite,
et tirant son autorité d'une description de l'existant faite de mémoire. Ce
qu'il faut supprimer, c'est la mémoire — pas nécessairement le contradicteur.

Corollaire inchangé : quand `vitruve` tourne, ce qu'il rend n'est pas à masquer.
Ses objections `BLOQUANT` et `SÉRIEUX` se remontent à Hugo **avec** le plan —
corrigées, ou assumées et dites.

⚠️ Le critère n'est pas « le plan est court » ni « je le sens bien ». C'est la
liste des quatre. Un plan d'une page sur le prélèvement y passe ; un plan de dix
pages sur un écran de configuration n'y passe pas.

### Ce que `cerberus-le-portier` ne remplace pas

Le hook `.githooks/pre-push` tourne de toute façon, et il est plus rapide que
lui sur ce qu'il couvre (les portes + les typechecks de ce qui a changé). Le
Cerbère ajoute ce que le hook a **volontairement** laissé à la CI — les tests,
l'ESLint type-aware, le build AOT — parce que les mettre au push ferait ce que
le `pre-commit` refuse.

Les deux se complètent : le hook interdit, Cerbère informe.

---

## 10. Commandes utiles

**Poste neuf — les prérequis, à installer une fois avant `pnpm install` :**
Node et pnpm (versions du `package.json` racine), Docker (Postgres de dev,
`pnpm dev:infra`), et **uv** (installe graphify et son Python, §10 bis) :

```bash
brew install uv          # ou : curl -LsSf https://astral.sh/uv/install.sh | sh
```

Pas besoin d'installer Python : uv télécharge celui que graphify demande.
Facultatif : Obsidian (`brew install --cask obsidian`), puis `pnpm docs`
ouvre la documentation comme coffre.
Sans uv, `pnpm install` réussit quand même et dit la commande à lancer.

```bash
pnpm dev:infra          # Postgres de dev (localhost:5433) — requis pour les e2e
pnpm dev:infra:down     # arrêt, données conservées
pnpm tool dev:infra:nuke  # arrêt + destruction du volume
pnpm tool dev:map:refresh # refabrique graphe OSRM + tuiles (dev:infra les fait une fois)

pnpm --filter lfd-api dev        # Nest en watch
pnpm --filter lfd-api lint
pnpm --filter lfd-api test
pnpm --filter lfd-api exec tsc --noEmit
pnpm --filter lfd-api dev:typecheck  # les SPECS, en watch — nest ne les compile pas
pnpm --filter lfd-api db:migrate  # / db:deploy, db:seed, db:studio
pnpm --filter lfd-api db:test:setup  # base jetable des e2e
pnpm --filter lfd-api seed:pim       # catalogue rejoué PAR LE BUS (cible locale only)
                                     #   SEED_PIM_SYNTHETIC_SHEETS=1 → allergènes INVENTÉS
                                     #   SEED_PIM_PUBLISH_ALL=1      → tout ce qui est publiable

pnpm lint               # turbo, toutes les apps
pnpm test
pnpm build
pnpm lint:gates         # les 93 portes du dépôt, toutes, et un résumé à la fin
pnpm gate <nom>         # une porte (pnpm gate --list : la liste, avec ce qu'elle tient)
pnpm lint:watch         # relance les portes dont un fichier lu change
pnpm tool               # les outils occasionnels (digests, carte, axe…) ; pnpm tool <nom>
```

Configurations WebStorm en un clic : `.run/`.

---

## 10 bis. Le graphe du dépôt — graphify (depuis le 2026-10-12)

**Installé tout seul** : le `prepare` de `pnpm install` lance
`dev-toolbox/graphify/install-graphify.mjs`, qui installe `graphifyy` à la
version épinglée (`dev-toolbox/graphify/graphify-version.mjs`, `uv tool`,
hors du dépôt) et construit le premier graphe. Les hooks `post-commit`,
`post-merge`, `post-checkout` le rafraîchissent, détachés : un geste git
n'attend jamais. Rien en CI ; `LFD_SKIP_GRAPHIFY=1` pour s'en passer. Le
graphe vit dans `graphify-out/`, local, jamais commité. Doc :
[`documentation/outillage/graphify.md`](documentation/outillage/graphify.md).

**Quand s'en servir — d'office, avant `Explore` et avant un grep large :**

```bash
graphify explain "CollectionBatch"         # D'ABORD : un symbole, qui l'appelle, qui le teste, quelle doc le cite
graphify path "OrderCollection" "Invoice"  # le chemin entre deux symboles
graphify query "…"                          # EN DERNIER : recherche par mots, faible ici
```

**Par un NOM de symbole, pas par une question.** Essayé le 2026-10-12 :
`explain "missedClosures"` rend en ~4 s le fichier, sa ligne, son appelant,
ses tests et les deux sections de plan qui le citent ; `query` sur la même
question en français part de mots (« Prélèvement », un `decide()` de la CI)
et rate le fichier — le code est en anglais, la prose en français, et
`query` cherche par mots. Chaque appel coûte ~4 s (le graphe pèse ~100 Mo) :
pour un nom exact déjà connu, un grep reste plus rapide.

et le rapport GRAPH_REPORT de `graphify-out/` pour les nœuds centraux et les liens
inattendus entre groupes — un lien qui traverse deux blocs est exactement le
couplage que la matrice du §3 interdit.

🔴 **Le graphe ORIENTE, il ne PROUVE pas.** Il ne voit que le code au dernier
rafraîchissement, et pas le sens d'un commentaire. Une affirmation sur le code se vérifie en **ouvrant le fichier**
— la règle du §9 bis tient toujours : un graphe en retard d'un commit dit
« absent » avec aplomb, comme un grep vide. Une absence dans le graphe n'est
jamais une absence dans le dépôt.
