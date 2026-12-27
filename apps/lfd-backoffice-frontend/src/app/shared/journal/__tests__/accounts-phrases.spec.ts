import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/**
 * **Les phrases des comptes et des paniers** (plan des phrases du journal,
 * lot D, 2026-09-19) : chaque type sur sa forme courante, et sur ses formes
 * d'avant quand il en a — une ligne ancienne se lit sans « undefined » et sans
 * inventer de nom.
 */

const CAFE = 'Café des Halles';

function company(type: string, payload: Record<string, unknown>): FactInput {
  return {
    type,
    payload,
    subjectType: 'company',
    subjectId: 'co_1',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

function person(
  type: string,
  payload: Record<string, unknown>,
  actorName = 'Jean Dupont',
): FactInput {
  return {
    type,
    payload,
    subjectType: 'user',
    subjectId: 'usr_1',
    actorName,
    actorType: 'customer',
  };
}

function sentence(input: FactInput): string {
  return renderFact(input).sentence;
}

function labels(input: FactInput): string[] {
  return renderFact(input).detail.map((row) => row.label);
}

describe('la déclaration et l’activation d’un client', () => {
  it('dit qui a ouvert le compte, et son détenteur', () => {
    const staff = company('company.declared', {
      subjectLabel: CAFE,
      via: 'staff',
      owner: null,
    });
    const self = company('company.declared', {
      subjectLabel: CAFE,
      via: 'self',
      owner: { id: 'usr_1', name: 'Jean Dupont' },
    });

    expect(sentence(staff)).toBe(
      'Colette Martin a ouvert le compte du client « Café des Halles », sans détenteur',
    );
    expect(sentence(self)).toBe(
      'Colette Martin a créé son compte pro : société « Café des Halles », détenteur : Jean Dupont',
    );
    expect(renderFact(self).segments).toContainEqual({
      kind: 'subject',
      text: CAFE,
      route: '/comptes-clients/co_1',
    });
  });

  /**
   * Régression : le client qui déclare sa société en est le détenteur, et la
   * phrase le disait deux fois (« Jean Dupont a déclaré sa société « X »,
   * détenteur : Jean Dupont », relevé le 2026-09-19).
   */
  it('ne répète pas le détenteur quand c’est l’auteur lui-même', () => {
    const own = renderFact({
      ...company('company.declared', {
        subjectLabel: CAFE,
        via: 'self',
        owner: { id: 'usr_1', name: 'Jean Dupont' },
      }),
      actorName: 'Jean Dupont',
      actorType: 'customer',
    });

    expect(own.sentence).toBe('Jean Dupont a créé son compte pro : société « Café des Halles »');
    expect(own.detail).toEqual([]);
  });

  it('lit la forme d’avant le lot B, le détenteur par son seul identifiant', () => {
    const old = company('company.declared', { via: 'staff', ownerUserId: 'usr_9' });

    expect(sentence(old)).toBe(
      'Colette Martin a ouvert le compte d’un client, détenteur : une personne (identifiant usr_9)',
    );
    expect(renderFact(old).detail).toEqual([]);
  });

  it('nomme l’étape franchie, et tourne sans le nom sur une ligne ancienne', () => {
    expect(sentence(company('company.step_reached', { subjectLabel: CAFE, step: 'kbis' }))).toBe(
      'Colette Martin a franchi l’étape « KBIS » de l’activation du client « Café des Halles »',
    );
    expect(sentence(company('company.step_reached', { step: 'billing' }))).toBe(
      'Colette Martin a franchi l’étape « Facturation » de l’activation d’un client',
    );
  });

  it('laisse la date d’activation et de certification au détail', () => {
    const activated = company('company.activated', {
      subjectLabel: CAFE,
      activatedAt: '2026-09-19T08:00:00.000Z',
    });

    expect(sentence(activated)).toBe(
      'Colette Martin a activé le compte du client « Café des Halles »',
    );
    expect(labels(activated)).toEqual(['Activé le']);
    expect(sentence(company('company.kbis_certified', { at: '2026-09-19T08:00:00.000Z' }))).toBe(
      'Colette Martin a certifié l’extrait KBIS d’un client',
    );
  });

  it('dit qu’un site porté a été activé automatiquement, et par quel principal', () => {
    const activated = company('company.activated', {
      subjectLabel: CAFE,
      activatedAt: '2026-09-19T08:00:00.000Z',
      mode: 'carried',
      carriedBy: { id: 'c_principal', name: 'Hôtels Alpins' },
    });

    expect(sentence(activated)).toBe(
      'Colette Martin a activé automatiquement le compte du client « Café des Halles », porté par Hôtels Alpins',
    );
    expect(labels(activated)).toEqual(['Activé le']);
  });

  it('dit la date de délivrance de l’extrait certifié, quand le fait la porte', () => {
    expect(
      sentence(
        company('company.kbis_certified', {
          at: '2026-09-19T08:00:00.000Z',
          issuedOn: '2026-08-12',
        }),
      ),
    ).toBe('Colette Martin a certifié l’extrait KBIS d’un client (délivré le 12/08/2026)');
  });

  it('dit qu’un KBIS retiré a coupé le compte — et laisse le « non » au détail', () => {
    const cut = company('company.kbis_revoked', {
      subjectLabel: CAFE,
      at: '2026-09-19T08:00:00.000Z',
      suspended: true,
    });
    const kept = company('company.kbis_revoked', {
      subjectLabel: CAFE,
      at: '2026-09-19T08:00:00.000Z',
      suspended: false,
    });

    expect(sentence(cut)).toBe(
      'Colette Martin a retiré la certification de l’extrait KBIS du client « Café des Halles », ce qui a suspendu son compte',
    );
    expect(labels(cut)).toEqual(['Le']);
    expect(labels(kept)).toEqual(['Le', 'Compte suspendu']);
  });

  it('nomme le fichier déposé, sous le nom d’aujourd’hui comme sous celui d’avant', () => {
    const expected =
      'Colette Martin a déposé l’extrait KBIS du client « Café des Halles » (kbis.pdf)';

    expect(
      sentence(company('company.kbis_uploaded', { subjectLabel: CAFE, fileName: 'kbis.pdf' })),
    ).toBe(expected);
    expect(sentence(company('company.kbis_uploaded_by_staff', { fileName: 'kbis.pdf' }))).toBe(
      'Colette Martin a déposé l’extrait KBIS d’un client (kbis.pdf)',
    );
  });
});

describe('l’identité et le règlement d’un client', () => {
  it('laisse les valeurs d’une identité corrigée au détail', () => {
    const corrected = company('company.identity_corrected', {
      subjectLabel: CAFE,
      raisonSociale: 'Café des Halles SARL',
      formeJuridique: 'SARL',
      siret: '12345678900011',
      siren: '123456789',
    });

    expect(sentence(corrected)).toBe(
      'Colette Martin a corrigé l’identité légale du client « Café des Halles »',
    );
    expect(labels(corrected)).toEqual(['Raison sociale', 'Forme juridique', 'SIRET', 'SIREN']);
  });

  it('nomme les champs modifiés — par leur mot, ou tels quels sur une ligne ancienne', () => {
    expect(
      sentence(
        company('company.identity_edited', { subjectLabel: CAFE, fields: ['enseigne', 'siret'] }),
      ),
    ).toBe('Colette Martin a modifié l’identité du client « Café des Halles » : enseigne, SIRET');
    expect(sentence(company('company.identity_edited', { fields: ['Enseigne commerciale'] }))).toBe(
      'Colette Martin a modifié l’identité d’un client : enseigne commerciale',
    );
  });

  it('dit les conditions accordées, et leur retrait', () => {
    expect(
      sentence(
        company('company.payment_terms_granted', { subjectLabel: CAFE, terms: ['monthly'] }),
      ),
    ).toBe(
      'Colette Martin a accordé au client « Café des Halles » les conditions de règlement : paiement au compte',
    );
    expect(sentence(company('company.payment_terms_granted', { terms: [] }))).toBe(
      'Colette Martin a retiré les conditions de règlement d’un client',
    );
  });

  it('dit la demande de délai du client, et son retrait', () => {
    expect(
      sentence(
        company('company.payment_term_requested', {
          subjectLabel: CAFE,
          before: null,
          after: 'monthly',
        }),
      ),
    ).toBe('Colette Martin a demandé le paiement au compte pour le client « Café des Halles »');
    expect(
      sentence(
        company('company.payment_term_requested', {
          subjectLabel: CAFE,
          before: 'monthly',
          after: null,
        }),
      ),
    ).toBe(
      'Colette Martin a retiré la demande de paiement au compte du client « Café des Halles »',
    );
  });

  it('dit le geste sur le statut du compte', () => {
    expect(
      sentence(company('company.status_changed', { subjectLabel: CAFE, action: 'suspend' })),
    ).toBe('Colette Martin a suspendu le compte du client « Café des Halles »');
    expect(sentence(company('company.status_changed', { action: 'terminate' }))).toBe(
      'Colette Martin a résilié le compte d’un client',
    );
  });
});

describe('la référence de commande d’un client', () => {
  it('dit « donne une référence de commande », la case et l’héritage des sites', () => {
    const input = company('company.external_order_number_set', {
      subjectLabel: CAFE,
      own: true,
      sitesInherit: true,
      siteOverrides: [
        { company: { id: 'co_b', name: 'Chalet B' }, enabled: false },
        { company: { id: 'co_c', name: 'Chalet C' }, enabled: null },
      ],
    });

    const said = sentence(input);
    expect(said).toContain('« donne une référence de commande »');
    expect(said).toContain(': oui, ses sites aussi');
    expect(said).toContain('Chalet B : non');
    expect(said).toContain('Chalet C : comme le principal');
    expect(said).not.toContain('numéro de commande');
    expect(labels(input)).not.toContain('Dérogations des sites');
  });

  it('un site revenu à l’héritage par sa fiche : « comme le principal », jamais « non »', () => {
    const said = sentence(
      company('company.external_order_number_set', {
        subjectLabel: 'Chalet B',
        own: null,
        sitesInherit: false,
        siteOverrides: [],
      }),
    );

    expect(said).toContain(': comme le principal');
    expect(said).not.toContain(': non');
  });
});

describe('la facture à part demandée au panier', () => {
  it('dit l’ouverture et la fermeture, sans rien laisser au détail', () => {
    const opened = company('company.separate_invoice_choice_set', {
      subjectLabel: CAFE,
      enabled: true,
    });
    const closed = company('company.separate_invoice_choice_set', {
      subjectLabel: CAFE,
      enabled: false,
    });

    expect(sentence(opened)).toBe(
      'Colette Martin a permis au client « Café des Halles » de demander une facture à part au panier',
    );
    expect(sentence(closed)).toBe(
      'Colette Martin a retiré au client « Café des Halles » la demande de facture à part au panier',
    );
    expect([...labels(opened), ...labels(closed)]).toEqual([]);
  });
});

describe('les adresses d’un client', () => {
  it('dit l’adresse de facturation par sa ville', () => {
    expect(
      sentence(
        company('company.billing_address_saved', {
          subjectLabel: CAFE,
          ville: 'Paris',
          codePostal: '75011',
        }),
      ),
    ).toBe(
      'Colette Martin a enregistré l’adresse de facturation du client « Café des Halles », à Paris (75011)',
    );
  });

  it('cite l’adresse de livraison par son lieu, sur la forme courante comme sur l’ancienne', () => {
    const current = company('company.delivery_address_added', {
      subjectLabel: CAFE,
      address: { id: 'adr_1', ville: 'Paris', codePostal: '75011' },
    });
    const old = company('company.delivery_address_updated', {
      addressId: 'adr_1',
      ville: 'Lyon',
      codePostal: '69001',
    });

    expect(sentence(current)).toBe(
      'Colette Martin a ajouté l’adresse de livraison à Paris (75011) au client « Café des Halles »',
    );
    expect(renderFact(current).detail).toEqual([]);
    expect(sentence(old)).toBe(
      'Colette Martin a modifié l’adresse de livraison à Lyon (69001) d’un client',
    );
  });

  it('dit l’identifiant d’une adresse que la ligne ancienne ne situe pas', () => {
    expect(sentence(company('company.delivery_address_removed', { addressId: 'adr_1' }))).toBe(
      'Colette Martin a supprimé une adresse de livraison (identifiant adr_1) d’un client',
    );
    expect(
      sentence(
        company('company.default_delivery_set', {
          subjectLabel: CAFE,
          address: { id: 'adr_1', ville: 'Paris', codePostal: '75011' },
        }),
      ),
    ).toBe(
      'Colette Martin a fait de l’adresse de livraison à Paris (75011) du client « Café des Halles » l’adresse par défaut',
    );
  });

  it('dit le geste sur une procédure de livraison, jamais ce qui a été écrit', () => {
    const current = company('company.delivery_procedure_edited', {
      subjectLabel: CAFE,
      address: { id: 'adr_1', ville: 'Paris', codePostal: '75011' },
      action: 'step_added',
    });
    const retired = company('company.delivery_procedure_edited_by_staff', {
      companyId: 'co_1',
      addressId: 'adr_1',
      action: 'reordered',
    });

    expect(sentence(current)).toBe(
      'Colette Martin a modifié la procédure de livraison de l’adresse à Paris (75011) du client « Café des Halles » : étape ajoutée',
    );
    expect(sentence(retired)).toBe(
      'Colette Martin a modifié la procédure de livraison d’une adresse de livraison (identifiant adr_1) d’un client : étapes réordonnées',
    );
    expect(renderFact(retired).detail).toEqual([]);
  });

  it('nomme le geste sur la photo d’une étape, distinct d’une étape modifiée', () => {
    const photo = (action: string) =>
      company('company.delivery_procedure_edited', {
        subjectLabel: CAFE,
        address: { id: 'adr_1', ville: 'Paris', codePostal: '75011' },
        action,
      });

    expect(sentence(photo('step_photo_replaced'))).toBe(
      'Colette Martin a modifié la procédure de livraison de l’adresse à Paris (75011) du client « Café des Halles » : photo d’une étape remplacée',
    );
    expect(sentence(photo('step_photo_removed'))).toBe(
      'Colette Martin a modifié la procédure de livraison de l’adresse à Paris (75011) du client « Café des Halles » : photo d’une étape retirée',
    );
  });

  it('dit le mode d’acheminement préféré, le lieu et la signature', () => {
    const delivery = company('company.fulfillment_preference_set', {
      subjectLabel: CAFE,
      method: 'delivery',
      pickupAddressId: null,
      deliveryAddress: { id: 'adr_1', ville: 'Paris', codePostal: '75011' },
      signatureRequired: true,
    });
    const pickup = company('company.fulfillment_preference_set', {
      method: 'pickup',
      pickupAddressId: 'pa_1',
      deliveryAddressId: null,
      signatureRequired: false,
    });
    const none = company('company.fulfillment_preference_set', {
      subjectLabel: CAFE,
      method: null,
      pickupAddressId: null,
      deliveryAddress: null,
      signatureRequired: false,
    });

    expect(sentence(delivery)).toBe(
      'Colette Martin a réglé le client « Café des Halles » en livraison par coursier par défaut, à Paris (75011), signature exigée',
    );
    expect(labels(delivery)).toEqual(['Point de retrait']);
    // Une ligne d'avant le 2026-10-30 : le point par son seul id, donc « en
    // retrait » sans lieu — plus jamais « au laboratoire », qui était faux.
    expect(sentence(pickup)).toBe('Colette Martin a réglé un client en retrait par défaut');
    expect(labels(pickup)).toEqual([
      'Point de retrait',
      'Adresse de livraison',
      'Signature exigée',
    ]);
    expect(sentence(none)).toBe(
      'Colette Martin a retiré le mode d’acheminement par défaut du client « Café des Halles »',
    );
  });
});

describe('les personnes d’un client', () => {
  it('nomme le contact et son rôle — ou son identifiant sur une ligne ancienne', () => {
    expect(
      sentence(
        company('company.contact_added', {
          subjectLabel: CAFE,
          contact: { id: 'cc_1', name: 'Jean Dupont' },
          role: 'admin',
        }),
      ),
    ).toBe(
      'Colette Martin a ajouté le contact Jean Dupont au client « Café des Halles », rôle : administrateur',
    );
    // Régression : une valeur LIBRE (un rôle saisi, hors de l'ensemble) était
    // mise en minuscule comme un mot du dictionnaire (relevé le 2026-09-19).
    expect(
      sentence(company('company.contact_updated', { contactId: 'cc_1', role: 'Gérant' })),
    ).toBe('Colette Martin a modifié un contact (identifiant cc_1) d’un client, rôle : Gérant');
    expect(
      sentence(company('company.contact_removed', { subjectLabel: CAFE, contact: { id: 'cc_1' } })),
    ).toBe('Colette Martin a retiré un contact (identifiant cc_1) du client « Café des Halles »');
  });

  it('dit le changement d’interlocuteur principal', () => {
    expect(sentence(company('company.primary_contact_changed', { subjectLabel: CAFE }))).toBe(
      'Colette Martin a changé l’interlocuteur principal du client « Café des Halles »',
    );
  });

  it('dit l’accès ouvert, à qui, et avec quel rôle', () => {
    expect(
      sentence(
        company('company.access_opened', {
          subjectLabel: CAFE,
          person: { id: 'usr_1', name: 'Jean Dupont' },
          role: 'owner',
        }),
      ),
    ).toBe(
      'Colette Martin a ouvert à Jean Dupont un accès à l’espace du client « Café des Halles », rôle : détenteur du compte',
    );
    expect(sentence(company('company.access_opened', { userId: 'usr_1', role: 'orders' }))).toBe(
      'Colette Martin a ouvert à une personne (identifiant usr_1) un accès à l’espace d’un client, rôle : commandes',
    );
  });

  it('dit un transfert de détention par les noms, le nouveau détenteur puis l’ancien', () => {
    expect(
      sentence(
        company('company.ownership_transferred', {
          subjectLabel: CAFE,
          from: { id: 'usr_1', name: 'Jean Dupont' },
          to: { id: 'usr_2', name: 'Lou Martin' },
        }),
      ),
    ).toBe(
      'Colette Martin a transféré la détention du client « Café des Halles » à Lou Martin (détenteur jusque-là : Jean Dupont)',
    );
    expect(
      sentence(
        company('company.ownership_transferred', {
          subjectLabel: CAFE,
          from: { id: 'usr_1' },
          to: { id: 'usr_2' },
        }),
      ),
    ).toBe(
      'Colette Martin a transféré la détention du client « Café des Halles » à une personne (identifiant usr_2) (détenteur jusque-là : une personne (identifiant usr_1))',
    );
  });

  it('dit un RIB par sa fin et son titulaire, jamais l’IBAN', () => {
    const first = company('company.bank_account_changed', {
      subjectLabel: CAFE,
      bankAccountId: 'cba_1',
      before: null,
      after: { last4: '1234', holder: 'Café des Halles SARL' },
      via: 'customer',
    });
    const replaced = company('company.bank_account_changed', {
      bankAccountId: 'cba_2',
      before: { last4: '1234', holder: 'A' },
      after: { last4: '5678', holder: 'B' },
      via: 'staff',
    });

    expect(sentence(first)).toBe(
      'Colette Martin a déposé le RIB du client « Café des Halles » : …1234 (Café des Halles SARL)',
    );
    expect(labels(first)).toEqual(['RIB']);
    expect(sentence(replaced)).toBe(
      'Colette Martin a changé le RIB d’un client de …1234 (A) à …5678 (B)',
    );
  });
});

describe('les notes du commercial', () => {
  it.each([
    ['note_added', 'note ajoutée'],
    ['note_revised', 'note modifiée'],
    ['note_removed', 'note supprimée définitivement'],
    ['notes_reordered', 'notes reclassées'],
  ])('dit le geste « %s » par le dictionnaire des valeurs', (action, said) => {
    expect(
      sentence(company('company.client_note_edited_by_staff', { subjectLabel: CAFE, action })),
    ).toBe(
      `Colette Martin a modifié les notes du commercial du client « Café des Halles » : ${said}`,
    );
  });

  it('lit la forme d’avant, et ne dit jamais le contenu d’une note', () => {
    const old = renderFact(
      company('company.client_note_edited_by_staff', {
        companyId: 'co_1',
        noteId: 'note_1',
        action: 'note_added',
      }),
    );
    const outOfSchema = renderFact(
      company('company.client_note_edited_by_staff', {
        action: 'note_added',
        title: 'Rendez-vous secret',
        body: 'Remise de 30 %',
      }),
    );

    expect(old.sentence).toBe(
      'Colette Martin a modifié les notes du commercial d’un client : note ajoutée',
    );
    expect(old.detail).toEqual([{ label: 'Note', value: '(identifiant note_1)' }]);
    expect(outOfSchema.sentence).not.toContain('secret');
    expect(outOfSchema.detail).toEqual([]);
  });
});

describe('la personne', () => {
  /**
   * Régression : « Le système a créé son compte » (2026-11-07) — l'abonné qui
   * écrit le fait tourne en arrière-plan, et la ligne ne disait ni qui, ni
   * quel genre de compte.
   */
  it('dit le compte particulier par son numéro court, jamais par « Le système »', () => {
    const registered = renderFact({
      type: 'user.registered',
      payload: { subjectLabel: 'Jean Dupont' },
      subjectType: 'user',
      subjectId: 'cmhd2k7xq0000abcdx9f3k2',
      actorName: '',
      actorType: 'system',
    });

    expect(registered.sentence).toBe('Client X9F3K2 a créé son compte particulier');
    expect(registered.segments).toContainEqual({
      kind: 'subject',
      text: 'Client X9F3K2',
      route: null,
    });
    expect(registered.detail).toEqual([]);
  });

  it('tourne sans identifiant', () => {
    expect(sentence({ ...person('user.registered', {}, ''), subjectId: '' })).toBe(
      'Un client a créé son compte particulier',
    );
  });

  /** Décision RGPD du 2026-11-07 : le journal montrait l'adresse des inscriptions anciennes. */
  it('ne montre pas l’adresse d’une inscription ancienne, ni dans la phrase ni au détail (RGPD)', () => {
    const old = renderFact(person('user.registered', { email: 'jean@exemple.fr' }, ''));

    expect(old.sentence).toBe('Client USR_1 a créé son compte particulier');
    expect(old.detail).toEqual([]);
    expect(JSON.stringify(old)).not.toContain('jean@exemple.fr');
  });

  it('nomme les champs d’un profil, jamais leurs valeurs', () => {
    expect(
      sentence(
        person('user.profile_updated', {
          subjectLabel: 'Jean Dupont',
          fields: ['firstName', 'phone'],
        }),
      ),
    ).toBe('Jean Dupont a modifié son profil : prénom, téléphone');
    expect(sentence(person('user.profile_updated', { fields: ['email'] }, ''))).toBe(
      'Un client a modifié son profil : adresse e-mail',
    );
  });

  it('dit pour qui l’équipe a fabriqué un lien de mot de passe', () => {
    const staff = (payload: Record<string, unknown>): FactInput => ({
      ...person('user.password_link_issued', payload),
      actorName: 'Colette Martin',
      actorType: 'staff',
    });

    expect(sentence(staff({ subjectLabel: 'Jean Dupont' }))).toBe(
      'Colette Martin a fabriqué un lien de mot de passe pour Jean Dupont, à lui remettre en personne',
    );
    expect(sentence(staff({}))).toBe(
      'Colette Martin a fabriqué un lien de mot de passe pour une personne, à lui remettre en personne',
    );
  });
});

describe('les paniers récurrents', () => {
  it('dit le rythme d’un panier ouvert', () => {
    expect(
      sentence(
        person('subscription.created', {
          subjectLabel: 'Jean Dupont',
          subscriptionId: 'sub_1',
          recurrence: 'weekly',
        }),
      ),
    ).toBe('Jean Dupont a ouvert un panier récurrent (chaque semaine)');
    expect(
      sentence(person('subscription.created', { subscriptionId: 'sub_1', recurrence: 'monthly' })),
    ).toBe('Jean Dupont a ouvert un panier récurrent (chaque mois)');
  });

  it('dit la pause et la reprise', () => {
    expect(
      sentence(person('subscription.status_changed', { before: 'active', after: 'paused' })),
    ).toBe('Jean Dupont a mis en pause un panier récurrent');
    expect(
      sentence(person('subscription.status_changed', { before: 'paused', after: 'active' })),
    ).toBe('Jean Dupont a réactivé un panier récurrent');
  });

  it('dit l’échéance sautée ou modifiée ; les lignes restent au détail', () => {
    const skipped = renderFact(
      person('subscription.occurrence_overridden', {
        date: '2026-09-19',
        before: null,
        after: { skipped: true, lines: [] },
      }),
    );
    const changed = renderFact(
      person('subscription.occurrence_overridden', {
        date: '2026-09-19',
        before: null,
        after: { skipped: false, lines: [{ sku: 'TAR-001', quantity: 3 }] },
      }),
    );

    expect(skipped.sentence).toBe(
      'Jean Dupont a sauté l’échéance du 19 septembre 2026 d’un panier récurrent',
    );
    expect(skipped.detail.map((row) => row.label)).toEqual(['Avant']);
    expect(changed.sentence).toBe(
      'Jean Dupont a modifié l’échéance du 19 septembre 2026 d’un panier récurrent',
    );
    expect(changed.detail.map((row) => row.label)).toContain('Après › Lignes');
  });

  it('dit le rythme et le mode d’un panier supprimé, le reste au détail', () => {
    expect(
      sentence(
        person('subscription.deleted', {
          recurrence: 'biweekly',
          status: 'active',
          startDate: '2026-09-01',
          endDate: null,
          fulfillmentMethod: 'pickup',
          pickupAddressId: 'pa_1',
          lines: [],
        }),
      ),
    ).toBe('Jean Dupont a supprimé un panier récurrent (toutes les 2 semaines, en retrait)');
  });

  it('nomme le lieu de retrait figé à l’écriture (§7, 2026-10-30)', () => {
    const named = { id: 'pa_1', name: 'Boutique Oberkampf' };
    const preference = company('company.fulfillment_preference_set', {
      subjectLabel: CAFE,
      method: 'pickup',
      pickupAddress: named,
      deliveryAddress: null,
      signatureRequired: false,
    });
    const deleted = person('subscription.deleted', {
      recurrence: 'weekly',
      status: 'active',
      startDate: '2026-09-01',
      endDate: null,
      fulfillmentMethod: 'pickup',
      pickupAddress: named,
      lines: [],
    });
    const bare = company('company.fulfillment_preference_set', {
      subjectLabel: CAFE,
      method: 'pickup',
      pickupAddress: 'pa_gone',
      deliveryAddress: null,
      signatureRequired: false,
    });

    expect(sentence(preference)).toBe(
      'Colette Martin a réglé le client « Café des Halles » en retrait à « Boutique Oberkampf » par défaut',
    );
    expect(labels(preference)).not.toContain('Point de retrait');
    expect(sentence(deleted)).toContain('(chaque semaine, en retrait à « Boutique Oberkampf »)');
    // Un point que l'annuaire ne nommait plus : « en retrait », l'id au détail.
    expect(sentence(bare)).toBe(
      'Colette Martin a réglé le client « Café des Halles » en retrait par défaut',
    );
    expect(labels(bare)).toContain('Point de retrait');
  });
});

describe('les demandes de contact', () => {
  it('dit le canal et pour qui', () => {
    expect(
      sentence(
        company('support.requested', {
          subjectLabel: CAFE,
          supportRequestId: 'sr_1',
          channel: 'phone',
        }),
      ),
    ).toBe(
      'Colette Martin a déposé une demande de contact par téléphone, pour le client « Café des Halles »',
    );
    expect(
      sentence(person('support.requested', { supportRequestId: 'sr_1', channel: 'email' })),
    ).toBe('Jean Dupont a déposé une demande de contact par e-mail');
  });

  it('dit qui a traité la demande', () => {
    expect(
      sentence(company('support.handled', { subjectLabel: CAFE, supportRequestId: 'sr_1' })),
    ).toBe('Colette Martin a traité une demande de contact, pour le client « Café des Halles »');
  });
});

describe('l’accès aux fonctionnalités', () => {
  // `shop` est retirée du catalogue depuis le 2026-10-09 : ces faits passés
  // gardent leurs mots par la table des clés retirées (`feature-levels.ts`).
  function feature(type: string, payload: Record<string, unknown>): FactInput {
    return { ...company(type, payload), subjectType: 'feature_access', subjectId: 'shop' };
  }

  it('dit le niveau d’avant et le nouveau, par leur mot', () => {
    expect(
      sentence(
        feature('feature_access.override_set', {
          subjectLabel: 'Boutique',
          value: 'closed',
          previousValue: 'order',
        }),
      ),
    ).toBe('Colette Martin a passé « Boutique » de Commander à Fermée');
    expect(
      sentence(
        feature('feature_access.override_set', {
          subjectLabel: 'Boutique',
          value: 'browse',
          previousValue: null,
        }),
      ),
    ).toBe('Colette Martin a passé « Boutique » à Voir, à la place du réglage par défaut');
  });

  it('dit le retour au défaut, et ce qui s’appliquait', () => {
    expect(
      sentence(
        feature('feature_access.override_cleared', {
          subjectLabel: 'Boutique',
          previousValue: 'closed',
        }),
      ),
    ).toBe('Colette Martin a rendu « Boutique » à son réglage par défaut (c’était Fermée)');
    expect(sentence(feature('feature_access.override_cleared', { previousValue: 'closed' }))).toBe(
      'Colette Martin a rendu une fonctionnalité (identifiant shop) à son réglage par défaut (c’était Fermée)',
    );
  });

  it('dit la société exemptée de son nom figé, ou de son identifiant sans nom', () => {
    expect(
      sentence(
        feature('feature_access.company_exemption_added', {
          subjectLabel: 'Planificateur de commandes',
          company: { id: 'co_1', name: 'Chalet Alpin' },
        }),
      ),
    ).toBe(
      'Colette Martin a ouvert « Planificateur de commandes » par exemption à la société « Chalet Alpin »',
    );
    expect(
      sentence(
        feature('feature_access.company_exemption_removed', {
          subjectLabel: 'Planificateur de commandes',
          company: { id: 'co_1' },
        }),
      ),
    ).toBe(
      'Colette Martin a retiré l’exemption de « Planificateur de commandes » accordée à une société (identifiant co_1)',
    );
  });

  it('dit l’exemption ouverte ou retirée, et laisse l’adresse au détail telle quelle', () => {
    const added = renderFact(
      feature('feature_access.exemption_added', {
        subjectLabel: 'Boutique',
        exemptionId: 'fx_1',
        email: 'testeur@exemple.fr',
      }),
    );
    const removed = renderFact(
      feature('feature_access.exemption_removed', {
        exemptionId: 'fx_1',
        email: 'testeur@exemple.fr',
      }),
    );

    expect(added.sentence).toBe('Colette Martin a ouvert « Boutique » à une adresse exemptée');
    expect(added.sentence).not.toContain('testeur');
    expect(added.detail).toContainEqual({ label: 'Adresse e-mail', value: 'testeur@exemple.fr' });
    expect(removed.sentence).toBe(
      'Colette Martin a retiré l’exemption d’une adresse sur une fonctionnalité (identifiant shop)',
    );
  });
});

describe('la décision réglée d’avance à la porte, par adresse (B3 bis)', () => {
  const ADDRESS = { id: 'adr_1', ville: 'Paris', codePostal: '75011' };

  it('dit la règle posée, l’adresse par son lieu, et le client', () => {
    const said = sentence(
      company('company.delivery_doorstep_rule_set', {
        subjectLabel: CAFE,
        address: ADDRESS,
        rule: 'bring_back',
      }),
    );

    expect(said).toContain('Colette Martin a réglé la décision à la porte sur rapporter');
    expect(said).toContain('Paris');
    expect(said).toContain(CAFE);
  });

  it('dit une adresse rendue au réglage de livraison', () => {
    expect(
      sentence(
        company('company.delivery_doorstep_rule_set', {
          subjectLabel: CAFE,
          address: ADDRESS,
          rule: null,
        }),
      ),
    ).toContain('a rendu au réglage de livraison la décision à la porte');
  });
});

describe('un point d’adresse corrigé d’après les livraisons (§6)', () => {
  const ADDRESS = { id: 'adr_1', ville: 'Chambéry', codePostal: '73000' };

  it('dit la porte déplacée, l’adresse par son lieu, et le client — sans coordonnées', () => {
    const said = sentence(
      company('company.delivery_address_point_corrected', {
        subjectLabel: CAFE,
        address: ADDRESS,
        point: 'door',
      }),
    );

    expect(said).toContain('Colette Martin a déplacé la porte de livraison');
    expect(said).toContain('Chambéry');
    expect(said).toContain(CAFE);
    expect(said).toContain('d’après les livraisons');
  });

  it('dit le stationnement posé', () => {
    expect(
      sentence(
        company('company.delivery_address_point_corrected', {
          subjectLabel: CAFE,
          address: ADDRESS,
          point: 'parking',
        }),
      ),
    ).toContain('a posé le stationnement');
  });
});

describe('le suivi commercial d’un client', () => {
  it('dit à qui la fiche est confiée, et qui la suivait', () => {
    expect(
      sentence(
        company('company.follower_changed', {
          subjectLabel: CAFE,
          before: null,
          after: { id: 'st_b', name: 'Lou Martin' },
        }),
      ),
    ).toBe('Colette Martin a confié le client « Café des Halles » à Lou Martin');
    expect(
      sentence(
        company('company.follower_changed', {
          subjectLabel: CAFE,
          before: { id: 'st_a', name: 'Ana Roy' },
          after: { id: 'st_b', name: 'Lou Martin' },
        }),
      ),
    ).toBe(
      'Colette Martin a confié le client « Café des Halles » à Lou Martin (suivi jusque-là par Ana Roy)',
    );
  });

  it('dit le retrait du suiveur, et un ancien membre sans nom par son identifiant', () => {
    expect(
      sentence(
        company('company.follower_changed', {
          subjectLabel: CAFE,
          before: { id: 'st_gone' },
          after: null,
        }),
      ),
    ).toBe(
      'Colette Martin a retiré le suivi du client « Café des Halles » (suivi jusque-là par une personne (identifiant st_gone))',
    );
  });
});
