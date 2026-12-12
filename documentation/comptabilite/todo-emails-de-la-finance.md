# TODO — un interrupteur automatique / manuel sur chaque e-mail de la finance

> Décidé par Hugo le 2026-12-12 : **aucun e-mail de la finance ne part sans
> un interrupteur automatique / manuel.** Relevé ouvert le même jour ; la
> colonne « Interrupteur » n'est remplie que pour ce qui a été vérifié dans le
> code.

| E-mail (modèle du bloc `mail`)                                   | Interrupteur                                                                                                                                                       | État         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| Facture du mois — `customer.invoice-issued`                      | la retenue suit l'émission automatique de l'entité, et « Envoyer aux clients »                                                                                     | ✅           |
| Facture libre — `customer.invoice-issued`                        | réglage de l'entité, manuel par défaut (`plan-facture-libre.md`, L6c)                                                                                              | ✅ sur `dev` |
| Avoir libre — `customer.credit-note-issued`                      | même réglage (L6d)                                                                                                                                                 | ✅ sur `dev` |
| Avis de prélèvement — `customer.collection-notice`               | interrupteur `autoCollectionEnabled` de l'entité (`PUT …/legal-entities/:id/auto-collection`) ; le bouton « Préparer le lot » envoie aussi : c'est le geste manuel | ✅           |
| Devis de période — `customer.period-quote`                       | indirect : l'émission automatique de l'entité coupe la clôture qui l'envoie ; pas de retenue propre à l'e-mail (la retenue ne vise que la facture)                 | 🟡 à décider |
| Récapitulatif d'un restaurant maison — `customer.in-house-recap` | aucun : cron mensuel `IN_HOUSE_RECAPS_CRON` ; seul le renvoi est manuel                                                                                            | ❌ à bâtir   |
| Lien de paiement d'une commande — `customer.order-payment-link`  | geste de l'équipe seulement (« renvoyer le lien ») : le clic tient lieu d'interrupteur                                                                             | ✅           |
| Paiement refusé — `customer.payment-failed`                      | aucun : envoyé au refus de la carte                                                                                                                                | ❌ à décider |
| Paiement expiré — `customer.payment-expired`                     | aucun : envoyé à la clôture automatique de la journée                                                                                                              | ❌ à décider |
| Remboursement d'un manque — `customer.order-shortfall-refunded`  | aucun : envoyé au remboursement automatique d'un manque                                                                                                            | ❌ à décider |
| Mandat à signer — `customer.mandate-to-sign`                     | geste de l'équipe seulement (« envoyer le mandat ») : le clic tient lieu d'interrupteur                                                                            | ✅           |

Relevé dans le code le 2026-12-12 (preuves : `send-collection-notice.handler.ts`,
`period-quote-notice-sender.ts`, `in-house-recap-mailer.ts`,
`resend-order-payment-link.handler.ts`, `send-payment-failed-mail.handler.ts`,
`send-payment-expired-mail.handler.ts`, `send-shortfall-refunded-mail.handler.ts`,
`send-mandate.handler.ts`). Aucun interrupteur global d'envoi n'existe dans le
bloc `mail`.

**À trancher par Hugo :**

- le récapitulatif d'un restaurant maison : un interrupteur par entité, comme la
  facture ;
- le devis de période : une retenue propre à l'e-mail, ou l'interrupteur
  d'émission suffit ;
- les e-mails de paiement de commande (refusé, expiré, remboursement d'un
  manque) : sont-ils « de la finance » au sens de la règle, ou des avis de
  commande qui doivent toujours partir ?
