// Auto-generated. Per-entity form-enhancements config for "Kursverwaltung".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["kursname", {"row": ["yoga_stil", "schwierigkeitsgrad"], "cols": "1fr 1fr"}, "kursleiter", {"row": ["kursdatum", "dauer_minuten"], "cols": "2fr 1fr"}, {"row": ["kursort", "max_teilnehmer"], "cols": "2fr 1fr"}, "preis", "beschreibung"],
  defaults: {
    'kursdatum': { kind: 'today', withTime: true },
    'schwierigkeitsgrad': { kind: 'lookup', key: 'alle_levels', label: 'Alle Levels' },
    'dauer_minuten': { kind: 'literal', value: 60 },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
