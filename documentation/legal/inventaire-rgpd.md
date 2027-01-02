# Inventaire RGPD : données, durées, purges, droits

> 🟠 **Inventaire du 2027-01-01.** Relevé dans le code, le schéma Prisma et sur
> les pages publiques de `lafoliecoffee.info`. Rien n'est bâti par ce document.
> Ce qui vit hors du dépôt (consoles Auth0, Cloudflare, Prisma, Stripe, Resend,
> Sentry, contrats signés, lignes en base) n'a **pas** été ouvert : c'est marqué
> « à vérifier ». Ce n'est pas un avis juridique ; les durées proposées se
> valident avec un juriste.

## Partie 1 : en simple

**Nous ne sommes pas conformes aujourd'hui.** La technique est plutôt en avance
(chiffrement des IBAN, droits par rôle, Sentry muet, registre tenu par une
porte). Ce qui manque est ce que la loi regarde en premier : l'information, les
durées, l'effacement.

| Sujet                              | État | En une phrase                                                                            |
| ---------------------------------- | ---- | ---------------------------------------------------------------------------------------- |
| Politique de confidentialité       | 🟠   | complète et publiée le 2027-01-01, en trois langues ; relecture par un juriste à faire   |
| Effacer un client                  | 🔴   | promis en ligne sous un mois ; aucun geste ne le fait                                    |
| Durées de conservation             | 🔴   | 457 des 507 colonnes du registre n'en ont pas ; les données clients n'y sont presque pas |
| Purges                             | 🟠   | sept tiennent une durée ; celles des e-mails et de la boîte d'envoi sont à blanc         |
| Preuves de retrait                 | 🔴   | noms, photos et signatures gardés sans limite, dans un bucket hors juridiction UE        |
| Accès et portabilité               | 🔴   | aucun export des données d'une personne                                                  |
| Allergies (santé)                  | 🟠   | accord, droit à part, purge à 30 jours ; l'analyse d'impact n'est pas trouvée            |
| Registre des traitements (art. 30) | 🔴   | un registre de colonnes existe ; le registre des traitements n'est qu'un brouillon       |
| Sous-traitants                     | 🟠   | connus ; contrats et régions non classés au dépôt                                        |
| Violation de données               | 🔴   | aucune procédure écrite pour les 72 heures                                               |
| Cookies                            | ✅   | uniquement des traceurs nécessaires sur la boutique, politique publiée                   |
| Accord marketing                   | ✅   | accord prouvé, double confirmation, désinscription en un clic                            |

L'ordre conseillé :

```mermaid
flowchart LR
  A["1. Publier une politique<br/>complète et une adresse"] --> B["2. Décider les durées<br/>(tableau § 4)"]
  B --> C["3. Allumer les purges<br/>déjà bâties"]
  C --> D["4. Effacer et exporter<br/>une personne"]
  D --> E["5. Purger le reste<br/>et l'imposer par une porte"]
```

## Partie 2 : technique

### 1. Les écarts, par gravité

#### 🔴 Bloquants

1. **La politique publiée est complète depuis le 2027-01-01**, en trois langues
   ([`texte-politique-de-confidentialite.md`](texte-politique-de-confidentialite.md)).
   Restent la relecture par un juriste et l'information du livreur, qui affiche
   encore « [À COMPLÉTER : contact] » ([`rgpd-livreur.md`](rgpd-livreur.md), § 7).
2. **Aucun effacement d'une personne** (art. 17), alors que la page le promet
   sous un mois. Le plan est prêt, non bâti, avec sept décisions à prendre :
   [`plan-supprimer-mon-compte.md`](plan-supprimer-mon-compte.md).
   « Supprimer un compte » au back-office archive une **société**, sans rien
   effacer. `CardCustomerErasure` (Stripe) est un port sans adaptateur, et la
   passerelle Auth0 ne sait pas supprimer un utilisateur.
3. **Les données clients n'ont ni durée ni purge** : comptes, sociétés,
   contacts, prospects, rendez-vous, demandes de support, notes du commercial,
   commandes et leurs copies au fournil, au colisage et à la livraison. Aucune
   colonne ne dit la dernière connexion (`first_login_at` seulement) : une purge
   des comptes inactifs n'a pas encore de quoi compter.
4. **Les preuves de retrait se gardent sans fin.**
   `PurgeHandoverProofsOlderThanCommand` et `EraseHandoverProofsCommand` sont
   bâties et testées, mais rien ne les émet : ni cron, ni route.
5. **Ces preuves sont dans `lfc-production`**, bucket sans juridiction UE, avec
   les photos d'incident et les fiches de fonction.
   [`architecture-stockage-r2.md`](../ops/architecture-stockage-r2.md) dit que
   ce bucket « ne désigne personne » : c'est faux depuis qu'il porte noms signés
   et photos. Une juridiction ne se change pas : il faut un bucket neuf et une
   recopie.

#### 🟠 Sérieux

6. **Deux purges comptent sans supprimer.** `OUTBOX_PURGE` et
   `MAIL_REQUEST_PURGE` valent `dry-run` par défaut, et le déploiement ne les
   pose pas (leur valeur réelle sur le Worker : à vérifier). La boîte d'envoi
   porte le contenu des e-mails. Aucun e-mail n'a encore un an ; les messages
   livrés depuis plus de 30 jours, eux, sont déjà en retard sur la règle.
7. **Le registre a un angle mort : les clients.** La porte `rgpd-staff` ne
   cherche les colonnes clients que dans une liste courte de tables. Absentes du
   registre, entre autres : `public.users`, `public.companies`,
   `public.company_contacts`, `public.company_bank_accounts`,
   `public.payment_mandates`, `public.orders`, `public.client_notes`,
   `public.support_requests`, `growth.leads`, `growth.appointments`,
   `production.production_order`, `folie_event.purchase`,
   `folie_event.registration`, `folie_event.selection`. Une colonne client
   neuve passe la porte sans un mot.
8. **Ni accès ni portabilité** (art. 15 et 20) : aucun export des données d'une
   personne. L'export CSV des clients sert l'équipe.
9. **Pas de registre des traitements** (art. 30) : seulement le brouillon d'une
   ligne en annexe de `rgpd-livreur.md`. La dérogation des moins de 250 salariés
   ne couvre ni les traitements non occasionnels, ni les données de santé.
10. **Analyse d'impact** (art. 35) : évoquée pour les allergies, non trouvée.
    À examiner aussi pour la position du livreur.
11. **Pas de procédure de violation** (art. 33 et 34) : qui décide, qui notifie
    la CNIL sous 72 heures, où s'écrit le registre des violations.
12. **Une lecture par agent envoie des données clients chez Anthropic** (noms,
    adresses, téléphones :
    [`lecture-par-l-agent.md`](../ops/lecture-par-l-agent.md), § 4). La
    politique le nomme ; le contrat reste à vérifier. Les données de santé et les fichiers en sont exclus.
13. **Le réceptionnaire n'est pas informé** quand il signe ou qu'on photographie
    la remise.
14. **Le départ d'un salarié** ferme son accès et s'arrête là : la fiche,
    l'utilisateur Auth0 et les abonnements push restent. Un abonnement push
    n'est oublié que par son appareil ou après des échecs répétés.

#### 🟡 À traiter ensuite

15. Le journal `growth.activity_events` garde noms et fonctions de l'équipe sans
    limite. Les formes actuelles des faits interdisent une clé `email` ;
    d'anciens faits (`user.registered`, `lead.captured`) ont pu en porter : à
    compter en base.
16. `ops.mail_send` porte une colonne `recipient`, et aucun code de production
    ne lit ni n'écrit plus la table : compter ses lignes, puis la vider.
17. Folie Events : inscrits, acheteurs et porteurs de billets sans durée. Seul le
    destinataire d'un transfert jamais accepté est oublié, 30 jours après la
    séance.
18. Événements : contact et adresses s'effacent quand on retire le contact ou
    change le client, jamais par ancienneté.
19. Le plan des sauvegardes verrouille des copies jusqu'à 400 jours : un
    effacement ne les atteindra pas. À dire dans la politique, et prévoir de
    rejouer les effacements après une restauration.
20. De l'audit de sécurité ([`audit-securite-2026-11-12.md`](../ops/audit-securite-2026-11-12.md)),
    à reprendre ici : en-têtes de sécurité (sur l'accueil de la boutique, ni CSP
    ni `X-Frame-Options` le 2027-01-01), photos gardées un an dans le cache du
    navigateur. La double authentification du staff se règle chez Auth0 : à
    vérifier.

### 2. Les données, par personne

| Personne                    | Données                                                                  | Où                                                                                         | Durée aujourd'hui                         |
| --------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------- |
| Client, invité compris      | nom, e-mail, téléphone, identifiant Auth0                                | `public.users`                                                                             | aucune                                    |
| Contacts d'une société      | nom, e-mail, téléphone, fonction, Kbis                                   | `public.companies`, `public.company_contacts`, bucket `kbis` (UE)                          | aucune                                    |
| Payeur                      | titulaire, adresse, IBAN chiffré, quatre derniers chiffres, mandat signé | `public.company_bank_accounts`, `public.payment_mandates`, `public.collection_batch_line`  | aucune ; un scan jamais signé est détruit |
| Acheteur                    | adresse figée, note, contenu                                             | `public.orders`, brouillons, `cart.shop_carts`, `recurring.basket`, factures et bons       | aucune                                    |
| Destinataire d'une commande | nom, téléphone, adresse recopiés                                         | `production.production_order`, `packing.packing_order`, `delivery.delivery_stop_execution` | aucune                                    |
| Réceptionnaire              | nom, signature, photos                                                   | `handover.order_handover_proof`, `delivery.delivery_incident`                              | aucune                                    |
| Prospect                    | nom, e-mail, téléphone, SIRET, notes                                     | `growth.leads`, `growth.appointments`, `public.client_notes`                               | aucune                                    |
| Auteur d'un message         | nom, e-mail, téléphone, texte, photos                                    | `public.customer_request`                                                                  | 12 mois, puis anonymisé                   |
| Demandeur de support        | téléphone, message                                                       | `public.support_requests`                                                                  | aucune                                    |
| Destinataire d'un e-mail    | adresse, langue, contenu en transit                                      | `mail.mail_request`, `platform.outbox`                                                     | 1 an et 30 jours, **à blanc**             |
| Abonné marketing            | adresse, preuve de l'accord                                              | `mail.mail_marketing_preference`                                                           | aucune                                    |
| Public de Folie Events      | nom, e-mail (acheteur, inscrit, porteur)                                 | `folie_event.purchase`, `.registration`, `.ticket`, `.selection`                           | aucune                                    |
| 🔴 Convive (**santé**)      | allergies, précision libre, célébration                                  | `seating.guest_allergies`, `seating.booking_celebration`                                   | 30 jours après la soirée                  |
| Livreur                     | tournées, heures, position au geste                                      | schéma `delivery`                                                                          | position 60 jours ; le reste, aucune      |
| Équipe                      | fiche, rôle, auteur de chaque geste                                      | `public.staff_users`, `growth.activity_events`, 322 colonnes d'auteur au registre          | aucune                                    |
| Partenaire, fournisseur     | nom, e-mail, téléphone                                                   | `public.vitrine_subscribers`, `events.*`, `folie_shop.supplier`                            | aucune                                    |

### 3. Les purges

#### Actives

Toutes passent par le cron du Worker `lfd-api`, qui sort en silence si
`RECOMPUTE_TOKEN` manque. Le code les dit actives ; leur effet en base n'a pas
été mesuré.

| Ce qui part                                          | Durée                    | Rythme    |
| ---------------------------------------------------- | ------------------------ | --------- |
| Allergies et célébrations                            | 30 jours après la soirée | 5 minutes |
| Position du livreur                                  | 60 jours                 | nuit      |
| Géocodage ([doc](rgpd-purge-du-geocodage.md))        | 365 jours                | nuit      |
| Demandes « Nous écrire », photos comprises           | 12 mois                  | nuit      |
| Destinataire d'un transfert de billet jamais accepté | 30 jours après la séance | heure     |
| Photos qualité jamais rattachées                     | 24 heures                | nuit      |
| Intentions de geste de l'équipe                      | 7 jours                  | nuit      |

#### Bâties, sans effet

| Ce qui devrait partir                                                                                        | Durée        | Ce qui manque                   |
| ------------------------------------------------------------------------------------------------------------ | ------------ | ------------------------------- |
| Messages livrés de la boîte d'envoi                                                                          | 30 jours     | `OUTBOX_PURGE=on`               |
| Suivi des e-mails et ses consultations (1 an), retours orphelins (30 jours), accords non confirmés (7 jours) | selon le cas | `MAIL_REQUEST_PURGE=on`         |
| Preuves de retrait                                                                                           | à décider    | une durée et un cron            |
| Preuves de retrait d'une personne, à sa demande                                                              | sans objet   | une route et un écran           |
| Client Stripe                                                                                                | sans objet   | l'adaptateur, avec l'effacement |

⚠️ Avant `OUTBOX_PURGE=on` : un fait réémis plus de 30 jours après sa livraison
serait livré de nouveau, sa clé n'étant plus connue
(`apps/lfd-api/src/platform/outbox/prisma-outbox-pruner.ts`). Lire d'abord les comptes que le passage à blanc
écrit chaque nuit.

### 4. Les durées à décider

Propositions. « CNIL » renvoie aux sources du § 7 ; « proposé » est un choix à
valider.

| Donnée                                 | Proposition                                        | Appui                                          |
| -------------------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| Compte client inactif                  | 2 ans après la dernière action, avec un avis avant | CNIL                                           |
| Client, usage commercial               | relation, puis 3 ans                               | CNIL                                           |
| Prospect, rendez-vous, notes           | 3 ans après le dernier contact **venu de lui**     | CNIL                                           |
| Factures et pièces comptables          | 10 ans, en archive à accès restreint               | Code de commerce, L. 123-22                    |
| Mandat et IBAN                         | durée du mandat, puis 13 mois                      | délai de contestation ; aligné sur notre texte |
| Copies au fournil, colisage, livraison | 90 jours, puis anonymisées                         | proposé                                        |
| Preuves de retrait et incidents        | 90 jours, gel possible en cas de litige            | proposé dans `rgpd-livreur.md`                 |
| Panier et brouillon abandonnés         | 90 jours                                           | proposé                                        |
| Demandes de support                    | 12 mois                                            | proposé, comme « Nous écrire »                 |
| Inscrits et porteurs de billets        | 12 mois après la séance, hors pièces comptables    | proposé                                        |
| Preuve d'accord ou d'opposition        | 3 ans après le retrait                             | CNIL : 3 ans au moins pour l'opposition        |
| Traces d'accès et journaux techniques  | 6 mois à 1 an                                      | CNIL                                           |
| Position du livreur                    | garder 60 jours                                    | CNIL : 2 mois                                  |
| Fiche d'un salarié parti               | accès coupé le jour même, fiche anonymisée ensuite | durée à fixer avec le juriste                  |

Le journal métier appelle une décision à part : le garder opposable demande une
base écrite, sinon les noms s'y remplacent par un identifiant à l'échéance.

### 5. Les sous-traitants et destinataires

| Destinataire                  | Ce qu'il reçoit                                 | Région connue au dépôt                         | À vérifier                       |
| ----------------------------- | ----------------------------------------------- | ---------------------------------------------- | -------------------------------- |
| Prisma Postgres               | toute la base                                   | non écrite                                     | région, contrat                  |
| Cloudflare                    | trafic, journaux, fichiers                      | `kbis` et `customers` en UE ; `production` non | contrat, durée des journaux      |
| Auth0 (Okta)                  | identités des clients et de l'équipe            | domaine `eu.auth0.com`                         | contrat, double authentification |
| Stripe                        | nom, e-mail, paiement                           | non écrite                                     | contrat                          |
| Resend                        | adresse et contenu des e-mails, réponses reçues | non écrite                                     | contrat, durée de garde          |
| Sentry                        | erreurs, sans personne ni IP                    | UE (Allemagne)                                 | contrat                          |
| Anthropic                     | ce que l'agent lit au back-office               | non écrite                                     | contrat, réglage de rétention    |
| Google, Facebook              | connexion sociale                               | sans objet                                     | Facebook est-il allumé ?         |
| Services push des navigateurs | avis à l'équipe                                 | sans objet                                     | contenu des avis                 |
| Base Adresse Nationale        | voie, code postal, ville                        | service public français                        | rien                             |
| Annuaire des entreprises      | recherche d'une société                         | service public français                        | rien                             |
| Banque, Chorus Pro            | prélèvements, factures au secteur public        | sans objet                                     | à citer dans la politique        |

La Direction reçoit un export des ventes conçu sans données personnelles.

### 6. Ce qui tient déjà

- **IBAN chiffrés** en AES-256-GCM ; seuls les quatre derniers chiffres se
  lisent. Cartes saisies chez Stripe.
- **Cloisonnement** entre sociétés vérifié par l'audit du 2026-11-12 ; droits de
  l'équipe par ressource.
- **Allergies** : droit séparé, exclues de l'agent, effaçables par le convive.
- **Adresses du suivi des e-mails** masquées, révélation tracée et plafonnée.
- **Sentry** réglé pour ne rien collecter de personnel, tenu par un test et une
  porte ; la mesure de trafic ne garde ni IP ni chemin complet.
- **Traceurs** de la boutique relevés et classés
  ([`registre-des-traceurs.md`](registre-des-traceurs.md)). Le site de billets
  et l'application de porte n'y sont pas.

### 7. Le chantier proposé

| Lot | Contenu                                                                                        | Qui             |
| --- | ---------------------------------------------------------------------------------------------- | --------------- |
| R0  | ✅ politique complète publiée en trois langues (2027-01-01) ; reste la relecture               | juriste         |
| R1  | valider le § 4 ; lire les comptes à blanc, puis allumer les deux purges d'e-mails              | Hugo            |
| R2  | porte étendue aux clients, toute colonne neuve avec sa durée ; registre complété               | code            |
| R3  | purge des preuves de retrait ; bucket UE pour preuves, incidents et fiches de fonction         | code, puis Hugo |
| R4  | effacement d'une personne, base et tiers (`plan-supprimer-mon-compte.md`)                      | code            |
| R5  | export des données d'une personne, depuis l'espace client et le back-office                    | code            |
| R6  | dernière activité, puis purges des comptes, prospects, copies et billets                       | code            |
| R7  | registre des traitements, analyses d'impact, contrats, procédure de violation, besoin d'un DPO | Hugo et juriste |

R3, R4 et R6 détruisent des données réelles : plan écrit, `vitruve` d'office,
passage à blanc avant d'allumer. En attendant R4, une demande d'effacement reçue
se traite à la main, sous un mois.

#### Ce qui reste à relever en production

À lancer soi-même, en lecture seule :

```sql
SELECT
  (SELECT count(*) FROM ops.mail_send) AS old_mail_tracking,
  (SELECT count(*) FROM handover.order_handover_proof) AS handover_proofs,
  (SELECT count(*) FROM platform.outbox
    WHERE occurred_at < now() - interval '30 days') AS old_outbox,
  (SELECT count(*) FROM growth.activity_events
    WHERE payload ? 'email') AS journal_with_email,
  (SELECT count(*) FROM growth.leads
    WHERE updated_at < now() - interval '3 years') AS stale_leads;
```

#### Sources

Lues par extraits de recherche le 2027-01-01, à rouvrir avant de figer une durée :
[référentiel de gestion commerciale](https://www.cnil.fr/sites/default/files/atoms/files/referentiel_traitements-donnees-caractere-personnel_gestion-activites-commerciales.pdf),
[guide des durées de conservation](https://www.cnil.fr/sites/cnil/files/atoms/files/guide_durees_de_conservation.pdf),
[géolocalisation des salariés](https://www.cnil.fr/fr/la-geolocalisation-des-vehicules-des-salaries),
[journalisation](https://www.cnil.fr/fr/la-cnil-publie-une-recommandation-relative-aux-mesures-de-journalisation),
[registre des traitements](https://www.cnil.fr/fr/RGPD-le-registre-des-activites-de-traitement).
