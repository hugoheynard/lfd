# La procédure de prélèvement simplifiée

> ✅ En production depuis le 2026-12-28. Demandée par Hugo le 2026-12-15 ; le choix se
> fait dans la page Procédure de prélèvement (décidé en bâtissant). Ce qui reste (le
> dossier zip, les codes clients, l'envoi par e-mail) est dans
> [`plan-procedure-simplifiee.md`](plan-procedure-simplifiee.md).

## Partie 1 — l'explication simple

En tête de **Comptabilité › Procédure de prélèvement**, on choisit **Complète** (les
cinq onglets) ou **Simplifiée** (une page). Le choix vaut pour la société, donc pour
toute l'équipe. Changer ne touche ni les factures, ni les fichiers, ni les retours.

```mermaid
flowchart LR
  P["Le cycle court<br/>bilan prévu"] --> E["Émettre<br/>factures, e-mails, fichier"]
  E --> T["Télécharger<br/>et marquer envoyé"]
  T --> C["Déposer sur CENET"]
  C --> R["Importer le retour<br/>de la banque"]
  E -->|"une facture est refusée"| S["Arrêt avant le fichier"]
  S --> E
  T -->|"il n'est jamais parti"| N["Je ne l'ai pas envoyé"]
```

- **Émettre** fait seulement ce qui reste à faire, et le dit avant.
- **Si une facture est refusée**, le fichier n'est pas préparé : elle attendrait le
  cycle suivant. On corrige, ou on clique de nouveau pour émettre sans elle.
- **Télécharger marque envoyé.** Le déposer sur CENET juste après.
- **Refaire le fichier** : pour un avis en échec, un mandat révoqué, un IBAN changé
  ou une date dépassée.
- **Je ne l'ai pas envoyé** : après avoir vérifié sur CENET. Ses factures
  redeviennent à prélever.

La page ne demande ni les imports de comptes et de mandats, ni « Remise signée », ni
le contrôle quotidien des retours. Elle n'atteste rien à la place de quelqu'un.

⚠️ **Un client sans adresse** (ni contact de facturation, ni détenteur) retient
l'envoi de tout le fichier. La page le nomme une fois le fichier préparé, pas avant.

## Partie 2 — la technique

### Le réglage

`entity_collection_settings.procedure_mode` (`complete` | `simplified`, CHECK, défaut
`complete`), porté par `EntityCollectionSettings.chooseProcedure`. Route :
`PUT admin/accounting/legal-entities/:id/collection-procedure`, sous
`b2b_accounting:write`. Deux faits au journal :
`legal_entity.simplified_collection_enabled` et `…_disabled`.

**On ne change pas de procédure** tant qu'un fichier téléchargé n'est ni marqué envoyé
ni annulé : il a pu partir. Le refus (409) le nomme.

### Contre le double prélèvement

🔴 En simplifié, **aucun fichier ne sort d'un lot qui n'est pas parti** :
`CollectionBatch.recordDownload` refuse un lot préparé, ou annulé sans avoir été envoyé
(`BatchFileNotSentError`). Sinon on pourrait télécharger, envoyer, refaire, et la banque
recevrait deux fichiers aux identifiants différents. L'écran envoie donc d'abord
(`closures/send`), puis télécharge ; si le téléchargement échoue, « Télécharger de
nouveau » est là.

Les autres gardes valent dans les deux procédures : échéance atteinte, avis pas partis,
fichier déjà téléchargé à refaire, retour déjà enregistré.

### Ce que l'état ne réclame plus

`ProcedureBatch.attestationsWaived` : envoyé suffit pour que l'étape fichier soit faite,
et aucun jour sans contrôle n'est réclamé. La table des procédures ne propose plus
d'exporter comptes et mandats. Un retour en suspens attend toujours son geste.

### L'écran

`procedure-de-prelevement/simplified-procedure/`. L'étape se calcule dans
`simplified-steps.ts`, de l'état lu au serveur. « Émettre » relit cet état entre chaque
commande, et envoie la clôture affichée : le serveur refuse si ce n'est pas la dernière.
Le bilan, les factures, les commandes écartées et les retours sont les composants de la
procédure complète.
