# TODO — un interrupteur automatique / manuel sur chaque e-mail de la finance

> Décidé par Hugo le 2026-12-12 : **aucun e-mail de la finance ne part sans
> un interrupteur automatique / manuel.** Relevé ouvert le même jour ; la
> colonne « Interrupteur » n'est remplie que pour ce qui a été vérifié dans le
> code.

| E-mail (modèle du bloc `mail`)                                   | Interrupteur                                                                   | État         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------ |
| Facture du mois — `customer.invoice-issued`                      | la retenue suit l'émission automatique de l'entité, et « Envoyer aux clients » | ✅           |
| Facture libre — `customer.invoice-issued`                        | réglage de l'entité, manuel par défaut (`plan-facture-libre.md`, L6c)          | ✅ sur `dev` |
| Avoir libre — `customer.credit-note-issued`                      | même réglage (L6d)                                                             | 🟡 en cours  |
| Avis de prélèvement — `customer.collection-notice`               | à vérifier                                                                     | ❓           |
| Devis de période — `customer.period-quote`                       | à vérifier                                                                     | ❓           |
| Récapitulatif d'un restaurant maison — `customer.in-house-recap` | à vérifier                                                                     | ❓           |
| Lien de paiement d'une commande — `customer.order-payment-link`  | à vérifier (un geste de l'équipe tient peut-être lieu d'envoi manuel)          | ❓           |
| Paiement refusé — `customer.payment-failed`                      | à vérifier                                                                     | ❓           |
| Paiement expiré — `customer.payment-expired`                     | à vérifier                                                                     | ❓           |
| Remboursement d'un manque — `customer.order-shortfall-refunded`  | à vérifier                                                                     | ❓           |
| Mandat à signer — `customer.mandate-to-sign`                     | à vérifier (envoi sur geste de l'équipe ?)                                     | ❓           |

Pour chaque ❓ : lire où la demande d'e-mail est écrite, dire s'il existe un
réglage ou si l'envoi est déjà un geste explicite de l'équipe, puis proposer
à Hugo l'interrupteur manquant.
