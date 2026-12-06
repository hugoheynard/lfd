import { dayList } from './planner-day-list';

describe('dayList', () => {
  it('dit un, deux ou trois jours du même mois, sans le mois', () => {
    expect(dayList(['2026-12-07'], 'fr')).toBe('lundi 7');
    expect(dayList(['2026-12-06', '2026-12-07'], 'fr')).toBe('dimanche 6 et lundi 7');
    expect(dayList(['2026-12-05', '2026-12-06', '2026-12-07'], 'fr')).toBe(
      'samedi 5, dimanche 6 et lundi 7',
    );
  });

  it('dit le mois quand les jours en changent, et « 1er » en français', () => {
    expect(dayList(['2025-12-31', '2026-01-01'], 'fr')).toBe(
      'mercredi 31 décembre et jeudi 1er janvier',
    );
  });

  it('suit la langue', () => {
    expect(dayList(['2026-12-06', '2026-12-07'], 'en')).toBe('Sunday 6 and Monday 7');
    expect(dayList(['2026-12-06', '2026-12-07'], 'it')).toBe('domenica 6 e lunedì 7');
  });
});
