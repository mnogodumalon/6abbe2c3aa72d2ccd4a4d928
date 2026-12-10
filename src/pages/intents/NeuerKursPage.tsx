/**
 * Neuer Kurs — 4-Schritt-Wizard.
 * Steps: 1) Kursleitung wählen → 2) Kurs (Name, Stil, Level) → 3) Termin & Plätze → 4) Prüfen & anlegen.
 * Reads: kursleiterverwaltung (Auswahl), kursverwaltung (Terminüberschneidung der Kursleitung).
 * Writes: kursverwaltung (createKursverwaltungEntry via Plan, kursleiter verknüpft).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { addMinutes, isValid, parseISO } from 'date-fns';
import { IconAlertTriangle } from '@tabler/icons-react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  useStepForm,
  useJourneySubmit,
  useRecordSearch,
  fieldText,
  fieldLookups,
  fieldDate,
  fieldNumber,
  refersTo,
  refFilter,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { tx } from '@/i18n';

function SoftWarning({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
      <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default function NeuerKursPage() {
  const [step, setStep] = useState(1);

  const leitung = useRecordSearch(servicePort, 'kursleiterverwaltung', {
    searchFields: ['vorname', 'nachname', 'email'],
    orderby: ['r.v_nachname asc'],
    toItem: (k) => {
      const stile = fieldLookups(k, 'yoga_stile').map((s) => s.label).join(', ');
      return {
        id: k.id,
        title: `${fieldText(k, 'vorname')} ${fieldText(k, 'nachname')}`.trim(),
        subtitle: fieldText(k, 'email'),
        stats: stile ? [{ label: tx('Yoga-Stile'), value: stile }] : undefined,
      };
    },
  });

  const kurs = useStepForm('kursverwaltung', {
    fields: [
      'kursleiter', 'kursname', 'beschreibung', 'yoga_stil', 'schwierigkeitsgrad',
      'kursdatum', 'dauer_minuten', 'kursort', 'max_teilnehmer', 'preis',
    ],
    steps: {
      kursleiter: 1, kursname: 2, beschreibung: 2, yoga_stil: 2, schwierigkeitsgrad: 2,
      kursdatum: 3, dauer_minuten: 3, kursort: 3, max_teilnehmer: 3, preis: 3,
    },
  });

  const leiterId = (kurs.get('kursleiter') as string | null) || null;

  // Bestehende Kurse der gewählten Kursleitung — für die Überschneidungswarnung
  const bestehend = useRecordSearch(servicePort, 'kursverwaltung', {
    searchFields: ['kursname'],
    filter: leiterId ? refFilter('kursleiter', leiterId) : undefined,
    where: (r) => (leiterId ? refersTo(r, 'kursleiter', leiterId) : false),
  });

  const submit = useJourneySubmit(
    servicePort,
    [{ key: 'kurs', entity: 'kursverwaltung', form: kurs, primary: true }],
    { draftKey: 'neuer-kurs' },
  );

  // Hinweis Schritt 2: passt der Stil zur Kursleitung?
  const leiterRecord = leiterId ? leitung.recordOf(leiterId) : undefined;
  const leiterStile = leiterRecord ? fieldLookups(leiterRecord, 'yoga_stile') : [];
  const gewaehlterStil = kurs.get('yoga_stil') as string | null;
  const stilPasstNicht =
    Boolean(gewaehlterStil) && leiterStile.length > 0 && !leiterStile.some((s) => s.key === gewaehlterStil);

  // Hinweis Schritt 3: überschneidet sich der Termin mit einem anderen Kurs derselben Kursleitung?
  const startRaw = kurs.get('kursdatum') as string | null;
  const dauer = Number(kurs.get('dauer_minuten')) || 60;
  const start = startRaw ? parseISO(startRaw) : null;
  const ende = start && isValid(start) ? addMinutes(start, dauer) : null;
  const kollisionen =
    start && ende && isValid(start)
      ? bestehend.records.filter((r) => {
          const s = fieldDate(r, 'kursdatum');
          if (!s) return false;
          const rs = parseISO(s);
          if (!isValid(rs)) return false;
          const re = addMinutes(rs, fieldNumber(r, 'dauer_minuten') ?? 60);
          return rs < ende && start < re;
        })
      : [];

  return (
    <IntentWizardShell
      title={tx('Neuer Kurs')}
      currentStep={step}
      onStepChange={setStep}
      forms={[kurs]}
      draftKey="neuer-kurs"
      intro={{
        description: tx('Plane einen neuen Yoga-Kurs mit Kursleitung, Details und Termin.'),
        needs: [tx('Kursleitung'), tx('Kursname und Stil'), tx('Datum, Dauer und Plätze')],
      }}
    >
      <WizardStep label={tx('Kursleitung')} description={tx('Wer soll den Kurs leiten?')}>
        <EntitySelectStep
          {...leitung.select}
          avatar="initials"
          selectedId={leiterId}
          searchPlaceholder={tx('Name oder E-Mail …')}
          onSelect={(id) => {
            kurs.set('kursleiter', id, leitung.labelOf(id));
            setStep(2);
          }}
        />
      </WizardStep>

      <WizardStep label={tx('Kurs')} description={tx('Wie heißt der Kurs und was erwartet die Teilnehmenden?')} needs={['kursleiter']}>
        <div className="space-y-4">
          {leiterStile.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {tx`Die Kursleitung unterrichtet: ${leiterStile.map((s) => s.label).join(', ')}`}
            </p>
          )}
          <Bound form={kurs} name="kursname" />
          <Bound form={kurs} name="beschreibung" rows={4} />
          <Bound form={kurs} name="yoga_stil" />
          {stilPasstNicht && (
            <SoftWarning>
              {tx`Dieser Stil gehört nicht zu den Yoga-Stilen der gewählten Kursleitung. Du kannst trotzdem fortfahren.`}
            </SoftWarning>
          )}
          <Bound form={kurs} name="schwierigkeitsgrad" as="choice" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => kurs.validate(['kursname', 'yoga_stil', 'schwierigkeitsgrad'])}
            nextStepLabel={tx('Termin & Plätze')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Termin & Plätze')} description={tx('Wann findet der Kurs statt und wie viele können mitmachen?')} needs={['kursleiter']}>
        <div className="space-y-4">
          <Bound form={kurs} name="kursdatum" />
          <Bound form={kurs} name="dauer_minuten" />
          {kollisionen.length > 0 && (
            <SoftWarning>
              {tx`Die Kursleitung hat zu dieser Zeit schon einen anderen Kurs: ${kollisionen.map((r) => fieldText(r, 'kursname')).join(', ')}. Du kannst trotzdem fortfahren.`}
            </SoftWarning>
          )}
          <Bound form={kurs} name="kursort" />
          <Bound form={kurs} name="max_teilnehmer" />
          <Bound form={kurs} name="preis" />
          <StepNav
            onBack={() => setStep(2)}
            onNext={() => kurs.validate(['kursdatum', 'dauer_minuten', 'max_teilnehmer'])}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!submit.done && (
          <SummaryStep
            forms={[kurs]}
            submit={submit}
            whatHappensNext={tx('Der Kurs wird angelegt und ist danach für Anmeldungen verfügbar.')}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          forms={[kurs]}
          submit={submit}
          restartLabel={tx('Weiteren Kurs planen')}
          next={[
            { label: tx('Zum Kurs anmelden'), href: '#/intents/kurs-anmelden' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Teilnehmende kannst du jetzt für den Kurs anmelden.')}
        />
      )}
    </IntentWizardShell>
  );
}
