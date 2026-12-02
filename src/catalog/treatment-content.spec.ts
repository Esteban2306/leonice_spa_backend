import {
  MAX_STEPS,
  TREATMENT_CONTENT,
} from '../../prisma/seed-data/treatment-content';

const treatments = TREATMENT_CONTENT.flatMap((category) =>
  category.treatments.map((treatment) => ({
    category: category.slug,
    ...treatment,
  })),
);

describe('treatment content', () => {
  it('has unique slugs per category', () => {
    const keys = treatments.map((t) => `${t.category}/${t.slug}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(treatments.map((t) => [`${t.category}/${t.slug}`, t] as const))(
    '%s has complete, bounded content',
    (_name, t) => {
      expect(t.tagline.trim()).not.toBe('');
      expect(t.summary.trim()).not.toBe('');
      expect(t.results.trim()).not.toBe('');
      expect(t.idealFor.length).toBeGreaterThan(0);
      expect(t.benefits.length).toBeGreaterThan(0);
      expect(t.steps.length).toBeGreaterThan(0);
      expect(t.steps.length).toBeLessThanOrEqual(MAX_STEPS);
      for (const text of [
        ...t.idealFor,
        ...t.benefits,
        ...t.aftercare,
        ...t.considerations,
      ]) {
        expect(text.trim()).not.toBe('');
      }
      for (const step of t.steps) {
        expect(step.title.trim()).not.toBe('');
        expect(step.description.trim()).not.toBe('');
      }
      const titles = t.steps.map((step) => step.title);
      expect(new Set(titles).size).toBe(titles.length);
    },
  );

  it('keeps the plancha as its own alisado step and mentions it in the summary', () => {
    const alisado = treatments.find((t) => t.slug === 'alisado');
    expect(alisado?.summary).toMatch(/plancha/i);
    expect(alisado?.steps.some((s) => /plancha/i.test(s.title))).toBe(true);
    expect(alisado?.steps.some((s) => /mascarilla/i.test(s.title))).toBe(true);
  });

  it('does not use the old "rehabilitación" wording under the revitalización name', () => {
    const t = treatments.find((x) => x.slug === 'terapia-de-rehabilitacion');
    const { slug: _slug, ...copy } = t ?? {};
    expect(JSON.stringify(copy)).not.toMatch(/rehabilitaci/i);
  });

  it('describes terapia kids for children and not as the old adult "kiss" therapy', () => {
    const t = treatments.find((x) => x.slug === 'terapia-kiss');
    expect(t?.summary).toMatch(/niñas y niños/);
    const { slug: _slug, ...copy } = t ?? {};
    expect(JSON.stringify(copy)).not.toMatch(/\bkiss\b/i);
  });
});
