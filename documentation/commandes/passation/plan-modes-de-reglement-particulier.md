# Plan — les modes de règlement d'une commande particulier saisie au comptoir

> **Plan, 2026-12-18. Rien n'est bâti.** Demande de Hugo du 2026-12-18. Prolonge
> [`commande-particulier-reglee-en-boutique.md`](commande-particulier-reglee-en-boutique.md)
> (la doc d'état du mode unique d'aujourd'hui).

## Partie 1 — en simple

Aujourd'hui, une commande de particulier notée au comptoir n'a qu'une façon de se
régler : « à régler en boutique », au retrait. Hugo en veut quatre :

| Mode à l'écran                       | Qui encaisse, et quand                                    | Bâti ici                |
| ------------------------------------ | --------------------------------------------------------- | ----------------------- |
| **Paiement boutique à la réception** | la caisse certifiée de la boutique, au retrait (l'actuel) | oui                     |
| **Prépaiement boutique**             | la caisse certifiée de la boutique, déjà fait             | oui                     |
| **Prépaiement application tierce**   | une application tierce (n'importe laquelle), déjà fait    | oui                     |
| **Envoyer un lien de paiement**      | nous, par carte, via un lien envoyé par e-mail            | **non** — décrit au § 6 |

Dans les trois premiers modes, **notre système ne sait jamais qu'il a encaissé** :
il note seulement _où_ l'argent a été ou sera pris. C'est ce qui garde la
tolérance « pas de logiciel de caisse »
([`pas-de-logiciel-de-caisse.md`](../../comptabilite/caisse/pas-de-logiciel-de-caisse.md) § 4).

Deux changements sur la fiche particulier :

- **l'e-mail devient facultatif**, et peut s'ajouter plus tard depuis la saisie ;
- **le nom de famille s'ajoute**, facultatif. Prénom et téléphone restent obligatoires.

Et une réponse à la question de Hugo — « garder une trace de ce que ça aurait coûté
dans l'app » : **c'est déjà le cas**. La commande est chiffrée au prix public de
la boutique (le rayon d'un particulier connecté) et garde son total TTC. Le
rapport « À régler en boutique » devient **« Commandes réglées hors système »**,
ventilé par mode : c'est le volume de chiffre d'affaires qui passe ailleurs, à
prix de l'app. Pour une application tierce, c'est **notre** prix, pas celui que
l'application a facturé : nous ne le connaissons pas.

```mermaid
flowchart LR
  S["Saisie particulier"] --> M{"Mode de règlement"}
  M -->|"à la réception"| A["shop_till"]
  M -->|"prépayé boutique"| B["shop_till_prepaid"]
  M -->|"prépayé appli tierce"| C["third_party_app + nom + référence"]
  M -.->|"lien de paiement, plus tard"| D["règlement chez nous"]
  A --> R["Retrait : encaisser X euros sur la caisse"]
  B --> R2["Retrait : déjà réglé en boutique"]
  C --> R3["Retrait : réglé par l'appli, réf."]
  A & B & C --> H["Rapport hors système, par mode"]
```

## Partie 2 — technique

### 1. Le modèle : trois lieux, une seule famille

`SettlementVenue` reste **le lieu** du règlement hors de chez nous ; il gagne deux
valeurs : `shop_till_prepaid` et `third_party_app`. `payment_status` reste
`not_required` pour les trois : rien n'est attendu chez nous.

Pourquoi deux valeurs d'enum, et pas une colonne « moment » à côté de
`shop_till` : `shop_till` est lu aujourd'hui avec le sens « l'argent est à
prendre au retrait » (montant au comptoir, libellés, e-mail). Lui ajouter un
« déjà payé » à côté ferait mentir chaque lecteur qui ne lit pas la seconde
colonne.

🔴 **Une valeur neuve ne rougit PAS partout** (vitruve, 2026-12-18). Les deux
lecteurs d'argent les plus exposés comparent par `if`, sans exhaustivité :
`settlement-regime.ts` rendrait `account` pour une commande prépayée (donc
l'annulation et son e-mail « rien ne sera facturé »), et le SQL de
`prisma-flow-rate.reader.ts` (`CASE … = 'shop_till' … not_required → 'account'`)
la rangerait « au compte ». Ces deux-là se réécrivent **en premier** dans B2,
chacun avec un test qui échoue avant ; `settlementRegimeOf` devient un `switch`
exhaustif sur le lieu. Les filtres `settlement_venue IS NULL` (CA, fournées,
prélèvement, fidélité, encours) excluent déjà les valeurs neuves : seuls leurs
commentaires « `shop_till` est la seule valeur » se réécrivent.

Le domaine nomme les deux questions qu'on pose au lieu, au lieu de comparer
à `"shop_till"` (inventaire du 2026-12-18 : 31 fichiers dans `apps/lfd-api/src`,
6 dans les contrats, 9 dans les fronts) :

- `isSettledOutsideUs(venue)` — vrai pour les trois : retrait seulement, annulation
  « rien à facturer chez nous », révision permise après l'arrêt, hors CA web,
  aucun point de fidélité, no-show permis ;
- `collectsAtHandover(venue)` — vrai pour `shop_till` seul : le montant à
  encaisser au comptoir (`settleAtShopTill`), le libellé « À régler en boutique ».

Chaque comparaison existante se range dans l'une des deux, une par une, dans le
lot B2 ; aucune n'est remplacée à l'aveugle.

### 2. L'application tierce : un nom, une référence

**Une liste réglable, et « Autre »** (Hugo, 2026-12-18) : un nom en texte
libre seul donnerait « Uber Eats », « UberEats », « uber », et un rapport par
application illisible. Réglages › Applications tierces tient une liste
(`third_party_apps` : id, nom, archivée), un agrégat qui refuse deux noms égaux
sans casse ni espaces et ne s'efface pas (archivage) ; la base le tient aussi
(index unique sur `lower(btrim(name))`), sans quoi deux créations simultanées
passeraient. À la saisie : la liste, ou « Autre » avec un nom libre, **refusé
s'il est celui d'une application de la liste non archivée** (« Uber Eats est
dans la liste : choisissez-la »). Le rapport regroupe par nom normalisé
(`lower(btrim(name))`) : une application choisie et la même saisie en « Autre »
avant son entrée dans la liste tombent sur la même ligne. Propriétaire : un
contexte `lafoliecoffee/third-party-apps/`, schéma `public`, fichier
`apps/lfd-api/prisma/schema/public/third-party-apps.prisma` ; `orders` ne le lit que par une
lecture nommée qu'il publie.

Trois colonnes nullables sur `orders` :

- `third_party_app_id` — l'application choisie dans la liste, `NULL` pour « Autre » ;
  pas de clé étrangère (une application archivée reste lisible) ;
- `third_party_app_name` (1–60 caractères) — **obligatoire** pour
  `third_party_app` : copie du nom à la passation (le snapshot), ou le nom libre
  d'« Autre » ;
- `third_party_order_reference` (texte libre, ≤ 80) — **facultative, mais
  importante** : l'écran la demande en évidence et la fiche commande signale
  son absence (« Référence de l'application non notée »).

Value object `ThirdPartySettlement { appName, orderReference | null }`, posé par
`Order.settleOutsideUs(mode)` seulement, à la passation. Les trois colonnes sont
**figées** comme le lieu (même déclencheur), à une exception près : la
référence **peut être complétée une fois** si elle était vide (`NULL → valeur`),
par un geste nommé `RecordThirdPartyReference`, journalisé
(`order.third_party_reference_recorded`). Une référence posée ne se réécrit pas.

### 3. Ce que la base tient (migrations, additives)

1. `…_les_lieux_de_reglement_hors_systeme` — seule dans son dossier (Postgres
   refuse d'utiliser une valeur d'enum dans la transaction qui l'ajoute) :
   `ALTER TYPE "SettlementVenue" ADD VALUE 'shop_till_prepaid'`, `'third_party_app'`.
2. `…_la_forme_du_reglement_hors_systeme` :
   - les trois colonnes (`third_party_app_id`, `_name`, `third_party_order_reference`) ;
   - `CHECK orders_third_party_shape` : nom posé **si et seulement si**
     `settlement_venue = 'third_party_app'` (avec `IS NOT NULL` explicites) ;
     id et référence seulement sur `third_party_app` ; `btrim(name) <> ''` et
     `btrim(reference) <> ''` (une référence vide serait figée vide et ne se
     compléterait plus : le value object rend `NULL` pour un blanc) ;
   - `orders_shop_till_shape` reste valable tel quel : il ne dit que
     « `settlement_venue IS NULL OR (…)` », donc couvre les nouvelles valeurs ;
   - le déclencheur `orders_settlement_venue_frozen` est **supprimé puis
     recréé** (`DROP TRIGGER` / `CREATE TRIGGER … BEFORE UPDATE OF
settlement_venue, payment_status, third_party_app_id, third_party_app_name,
third_party_order_reference`, nouvelle fonction, comparaisons en
     `IS DISTINCT FROM` seulement — un `<>` laisse passer `valeur → NULL`) — remplacer la seule
     fonction laisserait la liste des colonnes écoutées inchangée : `OLD.settlement_venue IS NOT NULL` (et non
     plus `= 'shop_till'`) interdit de quitter `not_required` ; le nom de
     l'application ne change jamais ; la référence ne passe que de `NULL` à une
     valeur (`OLD.ref IS NULL`, sinon `NEW.ref IS NOT DISTINCT FROM OLD.ref`) ;
     l'id et le nom ne changent jamais ;
   - le `CHECK` du no-show (`no_show` seulement sur `shop_till`) devient « sur
     un lieu hors système » (`settlement_venue IS NOT NULL`) — décision de
     Hugo, 2026-12-18 : **un no-show prépayé n'est pas remboursé**.
   - la table `third_party_apps` (index unique `lower(btrim(name))`) ;
   - `users.counter_registered_at` et `CHECK users_email_absent_shape`, posé
     `NOT VALID`, validé seulement si aucune ligne existante ne le viole.
3. Retours arrière dans `prisma/rollback/`. Une valeur d'enum ne se retire pas
   en Postgres : le retour arrière laisse le type, retire colonnes, `CHECK` et
   remet l'ancien déclencheur — à condition qu'aucune ligne n'ait pris les
   nouvelles valeurs (le script le vérifie et refuse sinon). 🔴 **Engagement** :
   dès la première commande prépayée en production, la migration n'a plus de
   retour arrière.

### 4. Les lecteurs, ce qu'ils disent

| Lecteur                                         | `shop_till`              | `shop_till_prepaid`        | `third_party_app`                               |
| ----------------------------------------------- | ------------------------ | -------------------------- | ----------------------------------------------- |
| régime (`settlementRegimeOf`)                   | `shop_till`              | `shop_till_prepaid`        | `third_party_app`                               |
| libellé staff (`@lfd/b2b-ui`)                   | À régler en boutique     | Prépayé en boutique        | Prépayé — {appli}                               |
| retrait (comptoir)                              | encaisser X € TTC        | déjà réglé en boutique     | réglé par {appli}, réf. {réf. ou « non notée »} |
| accusé de commande (si e-mail)                  | à régler en boutique     | réglée en boutique         | réglée par {appli}                              |
| espace client (`order.settlement`)              | À régler en boutique     | Réglée en boutique         | Réglée par une application                      |
| annulation                                      | rien à facturer          | **voir § 7, question 1**   | **voir § 7, question 1**                        |
| CA web, fidélité                                | exclus                   | exclus                     | exclus                                          |
| rapport hors système                            | ligne « à la réception » | ligne « prépayé boutique » | ligne « appli tierce »                          |
| taux d'écoulement (`flow-rate`, rattrapages)    | `shop_till`              | `shop_till` (même caisse)  | `third_party_app`                               |
| correction / supplément livré (libellés fermés) | à régler en boutique     | réglée en boutique         | réglée par {appli}                              |

🔴 **Contrat déjà servi** : `order.settlement` est lu par l'espace client en ligne
(`order-rows.ts`, `history-table.ts`, `order-detail.ts`) et `regime` par la
feuille (`order-sheet.ts`), avec des `Record` fermés. Une valeur neuve servie à
un front qui ne la connaît pas affiche `undefined`. Ordre de déploiement : **F0
d'abord**, qui n'est pas un lot purement front : il ouvre les enums fermés de
`@lfd/contracts` (`settlementRegimeSchema`, `FLOW_RATE_SETTLEMENTS`) — l'API les
compile aussi, mais ne sert encore aucune valeur neuve — et fait apprendre les
valeurs aux fronts (`Record` exhaustifs, dont les comparaisons `=== 'account'`
d'`order-rows.ts`). L'API qui les pose part ensuite. Les particuliers saisis au
comptoir sans e-mail n'ont pas d'espace client, mais ceux qui en ont un si.

### 5. La fiche particulier : e-mail facultatif, nom de famille

- **`users.email` reste `NOT NULL` ; l'absence est la chaîne vide**, comme
  `first_name` et `phone` (Hugo, 2026-12-18 : rendre la colonne nullable
  toucherait 31 sites d'envoi, la recherche d'invités, le rattachement et
  Auth0 — trop large pour un besoin du comptoir). Ce qui tient le vide :
  1. **le canal `mail`** (`mail/channels/requests/`) saute une demande dont le
     destinataire est vide et la trace « pas d'adresse, rien envoyé » — un seul
     point pour les 31 sites. Vérifié le 2026-12-18 : Resend n'est atteint que
     par `src/mail/` et `platform/mailer`. **Un seul autre envoi d'adresse** :
     Stripe (`card-customer-resolution.ts` → `customers.create`), qui refuse
     `''` — sans objet tant que le lien de paiement (§ 6) n'est pas bâti, qui
     l'exige déjà ;
  2. **les rapprochements par adresse** : au moins huit lectures ont
     `users.email` dans leur `where` (les quatre du comptoir et des invités,
     plus `prisma-user-profile.repository.ts` `findIdByEmail`,
     `prisma-company-member.repository.ts` `findAccountByEmail`,
     `prisma-impersonation-subjects.ts`, `unknown-subject-admission.ts`). Le
     mécanisme qui les tient toutes : **une lecture par adresse prend un
     `EmailAddress`**, qui refuse le vide — le type rend `''` inexprimable dans
     un `where`. B3 recompte ces lectures et fait passer celles qui prennent un
     `string` à `EmailAddress` ;
  3. **la base** : `invited_by` ne suffit pas (vitruve : il est posé aussi pour
     les membres et détenteurs pros invités par l'équipe). Colonne additive
     `users.counter_registered_at` (timestamptz, nullable), posée par
     `ParticularRegistry.register` seulement ; `CHECK users_email_absent_shape` —
     `email <> ''` OU (`auth0_sub IS NULL` ET `counter_registered_at IS NOT NULL`) :
     seule une fiche particulier ouverte au comptoir, sans connexion, peut
     n'avoir pas d'adresse. Auth0 ne
     voit jamais le vide. Avant la migration, compter les `email = ''` déjà en
     production : le `CHECK` est posé `NOT VALID` puis validé seulement si le
     compte est nul.
     Les écrans qui montrent l'adresse (fiche client, recherche, export CSV des
     comptes) écrivent « sans e-mail » plutôt que rien. Retour arrière simple tant
     qu'aucune fiche n'est sans adresse.
- `ParticularIdentity` : `email: EmailAddress | null`, `lastName: PersonName | null`.
  La recherche ne rapproche jamais deux fiches par une adresse vide ; le contrôle
  « contact déjà pris » ne compare l'adresse que si elle est posée.
- **Modifier la fiche** (nom, téléphone, e-mail) passe par `ParticularIdentity`
  (e-mail nullable), jamais par `UserProfile`, qui reconstruit
  `EmailAddress.create(email)` et lèverait sur `''` (chemin aujourd'hui fermé :
  il exige une connexion).
- **Ajouter l'e-mail** à une fiche qui n'en a pas : `POST /admin/counter/particulars/:id/email`
  (clé d'intention, `b2b_place_order:write`), seulement si la fiche est un
  particulier, sans adresse et non connectable ; refusé si l'adresse est déjà
  celle de **n'importe quelle fiche** — particulier ou invité de la boutique :
  une adresse, une fiche (`counter-buyer-guest-file.ts`). Aucun index unique
  sur `users.email` : la lecture puis l'écriture se font sous
  `pg_advisory_xact_lock` sur l'adresse normalisée, pour fermer la course. Une adresse posée ne se
  remplace pas par ce geste.
- **Les e-mails** : sans adresse, rien ne part — tenu par le canal `mail`
  (point 1), pas par chaque appelant ; la fiche commande le dit (« pas
  d'adresse, aucun e-mail envoyé »).

### 6. Le lien de paiement — décrit, pas bâti

Décision de Hugo, 2026-12-18 : documenté, pas fait pour le moment.

- Seul mode qui fait encaisser **chez nous** : `payment_status = 'pending'` puis
  `paid` par le bloc `payment` ([`les-liens-de-paiement.md`](../../payment/les-liens-de-paiement.md)),
  `settlement_venue = NULL`, donc **compté dans le CA web** et dans la fidélité.
- Grisé à l'écran tant que la fiche n'a pas d'e-mail.
- À trancher le jour où on le bâtit : que fait le retrait si le lien n'est pas
  payé le jour J (refus, comme toute commande non réglée, ou bascule vers la
  caisse de la boutique — qui serait un changement de lieu, aujourd'hui interdit
  par la base).

### 6 bis. L'application tierce n'écrit jamais au client (Hugo, 2026-12-18)

Une commande `third_party_app` **n'envoie aucun e-mail au client**, qu'il ait une
adresse ou non : l'application tierce tient la relation. Ni accusé, ni
annulation, ni non-retrait, ni retard, ni modification. La règle vit dans le
domaine (`customerMailsAllowed(venue)`), lue par chaque abonné qui écrit au
client ; la fiche commande dit « l'application tierce prévient le client ».

Décidé par Hugo le 2026-12-18, pour `third_party_app` :

- **annulation permise** (le plan du fournil doit dire juste), sans e-mail, sans montant ni geste chez nous : le
  remboursement éventuel se fait dans l'application ;
- **révision des quantités permise**, avec l'avertissement à l'écran « écart de
  X € à régler dans l'application » ; rien d'enregistré chez nous.

### 7. La commande prépayée en boutique : annuler et modifier (Hugo, 2026-12-18)

**Annulation et révision des quantités permises**, comme pour toute commande
réglée hors système : la commande doit dire juste au plan du fournil, sans quoi
la production fabrique ce que le client ne veut plus. L'argent ne bouge pas
chez nous.

- **Révision** : l'avertissement à l'écran « écart de X € à régler à la caisse
  de la boutique » (en plus ou en moins) ; rien d'enregistré chez nous.
- **Annulation** : son régime est `shop_till_prepaid`, jamais `free`. Si la
  fiche a une adresse, l'e-mail dit « le remboursement se fait à la caisse de
  la boutique », sans montant — jamais « Rien ne vous sera facturé ».
- Le **reliquat** d'un particulier (`BACKORDER_PARTICULAR_VENUES = shop_till |
offered`) reste tel quel.

### 8. Lots

| Lot | Contenu                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F0  | fronts : valeurs neuves connues, libellé neutre pour une valeur inconnue (déployé d'abord)                                                                            |
| B1  | migrations § 3                                                                                                                                                        |
| B2  | domaine : `settlementRegimeOf` exhaustif et `flow-rate` d'abord, `isSettledOutsideUs` / `collectsAtHandover`, `ThirdPartySettlement`, chaque comparaison rangée       |
| B3  | fiche : adresse vide tenue par le canal `mail`, les 4 rapprochements et le `CHECK`, e-mail facultatif, nom de famille, ajout de l'e-mail, e-mails sautés sans adresse |
| B3b | réglages : liste des applications tierces (agrégat, écran)                                                                                                            |
| B4  | rapport « hors système » ventilé par mode                                                                                                                             |
| F1  | saisie : choix du mode (4 cartes, la 4ᵉ grisée « bientôt »), nom/référence appli, fiche                                                                               |
| F2  | retrait, fiche commande, rapport                                                                                                                                      |

Tests : e2e `order-shop-till-shape` étendue aux deux valeurs, une e2e
`counter-particular-prepaid`, une `counter-particular-without-email`.
