# Le mandat imprimé et le schéma du lot

**Ouvert le 2026-09-13. Relu dans le code le 2026-12-11.**

## Ce qui est fermé

- **Le schéma n'est écrit qu'à un endroit par mandat.** L'entité choisit CORE
  ou interentreprises ([`mandat-deux-schemas.md`](mandat-deux-schemas.md)) ;
  chaque mandat fige son schéma et son type de paiement à la frappe
  (`mandate.scheme`, `mandate.paymentType`, `domain/ports/collection-mandates.reader.ts`).
  Le lot porte un schéma (`collection-batch.ts`) et déclare
  `LclInstrm` depuis lui (`pain008-document.ts`) ; un fichier d'essai qui
  mêlerait deux schémas est refusé (`collection-test-file.ts`). Le formulaire
  imprimé lit le même schéma (`sepa-mandate-wording.ts`).
- **Un mandat ponctuel déjà prélevé sort du lot** : écarté `one_off_consumed`
  (`collection-assembly.ts`).
- **Un RIB ne se remplace plus sous un mandat actif**, ni par le client ni par
  le staff (409). L'amendement est suivi dans
  [`todo-mandat-restes-de-la-frappe.md`](todo-mandat-restes-de-la-frappe.md).
- Le contrat SDD interentreprises avec la Caisse d'Épargne est signé (dit par
  Hugo le 2026-09-14).

## Ce qui reste ouvert

- ⚠️ **Le libellé du mandat interentreprises** n'est pas confronté au modèle de
  la Caisse d'Épargne : le texte d'autorisation est fidèle au modèle EPC, pas
  une copie de celui que la banque attend. À aligner au mot près quand elle
  l'aura fourni.
- ⚠️ **La mention « 13 mois »** est retirée avec le paragraphe CORE : ce délai
  vise les opérations non autorisées, pas le remboursement. À confirmer avec la
  banque.

**La question à lui poser** : _quel modèle de mandat interentreprises
attendez-vous — le vôtre, ou le modèle EPC ?_

## Ce que ce TODO ne couvre pas

- **le balayage de caducité** — aucun mandat ne passe à `expired` après 36 mois ;
- **la séquence `FRST`/`SMNDA`** après un changement de banque du débiteur, et
  l'historique des changements de compte que le CFONB exige ;
- **les trois objections bloquantes** 1, 3 et 4 du §10 ;
- **le palier 3** du scellement de `creditor_iban` — supprimer la colonne
  claire, après ressaisie ;
- **les dix questions à la Caisse d'Épargne**, dont aucune ne se répond depuis le
  dépôt.
