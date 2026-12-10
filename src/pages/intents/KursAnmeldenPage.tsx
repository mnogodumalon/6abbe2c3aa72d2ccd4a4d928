/**
 * Kurs anmelden — 3-Schritt-Wizard.
 * Steps: 1) Kurs wählen (zukünftige Kurse, Plätze-Warnung) → 2) Teilnehmer erfassen → 3) Prüfen & anmelden.
 * Reads: kursverwaltung (Suche, Kursleiter-Namen), kursanmeldung (Zählung der belegten Plätze).
 * Writes: kursanmeldung (kurs → kursverwaltung).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, BudgetTracker, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IconAlertTriangle, IconInfoCircle } from '@tabler/icons-react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { BudgetTracker } from '@/components/blocks/BudgetTracker';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  useStepForm,
  useJourneySubmit,
  useRecordSearch,
  useRecordCount,
  fieldText,
  fieldLookup,
  fieldNumber,
  fieldDate,
  refFilter,
  refersTo,
  nowIso,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { tx, dateFnsLocale } from '@/i18n';

function formatKursDate(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    return format(parseISO(iso), 'EEE, dd.MM.yyyy · HH:mm', { locale: dateFnsLocale() });
  } catch {
    return iso;
  }
}

// Which experience levels fit which course level — a soft hint only.
const FITS: Record<string, string[]> = {
  anfaenger: ['keine_erfahrung', 'anfaenger'],
  fortgeschrittene: ['fortgeschritten', 'erfahren'],
};

export default function KursAnmeldenPage() {
  const [step, setStep] = useState(1);

  const kurse = useRecordSearch(servicePort, 'kursverwaltung', {
    searchFields: ['kursname', 'kursort'],
    filter: 'r.v_kursdatum > now()',
    where: r => (fieldDate(r, 'kursdatum') ?? '') > nowIso(),
    orderby: ['r.v_kursdatum asc'],
    toItem: (k, ctx) => ({
      id: k.id,
      title: fieldText(k, 'kursname'),
      subtitle: [formatKursDate(fieldDate(k, 'kursdatum')), ctx.ref('kursleiter')].filter(Boolean).join(' · '),
      status: fieldLookup(k, 'schwierigkeitsgrad') ?? undefined,
      stats: [
        { label: tx('Plätze gesamt'), value: fieldNumber(k, 'max_teilnehmer') ?? '—' },
        { label: tx('Ort'), value: fieldText(k, 'kursort') || '—' },
      ],
    }),
  });

  const anmeldung = useStepForm('kursanmeldung', {
    fields: ['kurs', 'teilnehmer_vorname', 'teilnehmer_nachname', 'teilnehmer_email', 'teilnehmer_telefon', 'erfahrungslevel', 'anmerkungen'],
    steps: {
      kurs: 1,
      teilnehmer_vorname: 2,
      teilnehmer_nachname: 2,
      teilnehmer_email: 2,
      teilnehmer_telefon: 2,
      erfahrungslevel: 2,
      anmerkungen: 2,
    },
  });

  const kursId = (anmeldung.get('kurs') as string | null) || null;
  const kursRecord = kursId ? kurse.recordOf(kursId) : undefined;
  const belegt = useRecordCount(servicePort, 'kursanmeldung', {
    filter: kursId ? refFilter('kurs', kursId) : undefined,
    where: a => refersTo(a, 'kurs', kursId),
    enabled: Boolean(kursId),
  });

  const submit = useJourneySubmit(
    servicePort,
    [{ key: 'anmeldung', entity: 'kursanmeldung', form: anmeldung, primary: true }],
    { draftKey: 'kurs-anmelden' },
  );

  const maxTeilnehmer = kursRecord ? fieldNumber(kursRecord, 'max_teilnehmer') ?? 0 : 0;
  const frei = belegt.count !== null ? maxTeilnehmer - belegt.count : null;
  const voll = frei !== null && frei <= 0;
  const kursName = kursRecord ? fieldText(kursRecord, 'kursname') : '';
  const kursDatum = kursRecord ? formatKursDate(fieldDate(kursRecord, 'kursdatum')) : '';
  const kursleiter = kursRecord ? kurse.refLabel(kursRecord, 'kursleiter') : undefined;
  const kursLevel = kursRecord ? fieldLookup(kursRecord, 'schwierigkeitsgrad') : null;

  const erfahrung = anmeldung.get('erfahrungslevel') as string | null;
  const fits = kursLevel ? FITS[kursLevel.key] : undefined;
  const levelMismatch = Boolean(erfahrung && fits && !fits.includes(erfahrung));

  const capacityCard = kursId && kursRecord && (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4 overflow-hidden">
      <div className="min-w-0">
        <p className="font-medium truncate">{kursName}</p>
        <p className="text-sm text-muted-foreground">
          {[kursDatum, kursleiter].filter(Boolean).join(' · ')}
        </p>
      </div>
      {belegt.count !== null && maxTeilnehmer > 0 && (
        <BudgetTracker
          format="count"
          unit={tx('Plätze')}
          budget={maxTeilnehmer}
          booked={belegt.count}
          label={tx('Kursauslastung')}
        />
      )}
      {voll && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-800">
          <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>{tx('Dieser Kurs ist ausgebucht. Du kannst die Person trotzdem anmelden.')}</span>
        </div>
      )}
      {frei !== null && !voll && (
        <p className="text-sm text-muted-foreground">
          {frei === 1 ? tx('Noch 1 Platz frei.') : tx`Noch ${frei} Plätze frei.`}
        </p>
      )}
    </div>
  );

  return (
    <IntentWizardShell
      title={tx('Kurs anmelden')}
      currentStep={step}
      onStepChange={setStep}
      forms={[anmeldung]}
      draftKey="kurs-anmelden"
      intro={{
        description: tx('Eine Person für einen kommenden Kurs anmelden.'),
        needs: [tx('Name und E-Mail der Person'), tx('Wunschkurs')],
      }}
    >
      <WizardStep label={tx('Kurs')} description={tx('Wähle einen kommenden Kurs — vergangene Kurse sind nicht buchbar.')}>
        <div className="space-y-4">
          <EntitySelectStep
            {...kurse.select}
            selectedId={kursId}
            onSelect={id => anmeldung.set('kurs', id, kurse.labelOf(id))}
            create={false}
            avatar="none"
            searchPlaceholder={tx('Kursname oder Ort …')}
            emptyText={tx('Aktuell sind keine kommenden Kurse geplant.')}
          />
          {capacityCard}
          <StepNav
            hideBack
            onNext={() => anmeldung.validate(['kurs'])}
            nextStepLabel={tx('Teilnehmer')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Teilnehmer')} description={tx('Wer nimmt teil?')} needs={['kurs']}>
        <div className="space-y-4">
          {voll && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-800">
              <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
              <span>{tx`„${kursName}“ ist ausgebucht — die Anmeldung ist trotzdem möglich.`}</span>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Bound form={anmeldung} name="teilnehmer_vorname" />
            <Bound form={anmeldung} name="teilnehmer_nachname" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Bound form={anmeldung} name="teilnehmer_email" />
            <Bound form={anmeldung} name="teilnehmer_telefon" />
          </div>
          <Bound form={anmeldung} name="erfahrungslevel" allowClear />
          {levelMismatch && kursLevel && (
            <div className="flex items-start gap-2 rounded-lg bg-blue-100 p-3 text-sm text-blue-700">
              <IconInfoCircle size={18} className="mt-0.5 shrink-0" />
              <span>{tx`Hinweis: Der Kurs ist für „${kursLevel.label}“ ausgelegt — das passt nicht ganz zum angegebenen Erfahrungslevel. Die Anmeldung ist trotzdem möglich.`}</span>
            </div>
          )}
          <Bound form={anmeldung} name="anmerkungen" rows={3} />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() =>
              anmeldung.validate(['teilnehmer_vorname', 'teilnehmer_nachname', 'teilnehmer_email', 'teilnehmer_telefon', 'erfahrungslevel', 'anmerkungen'])
            }
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')} needs={['kurs']}>
        {!submit.done && (
          <SummaryStep
            forms={[anmeldung]}
            submit={submit}
            items={kursDatum ? [{ key: 'kursdatum', label: tx('Kurstermin'), value: kursDatum, keys: ['kurs'], step: 1 }] : []}
            whatHappensNext={tx('Die Anmeldung wird sofort beim Kurs gespeichert.')}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          submit={submit}
          forms={[anmeldung]}
          title={tx('Anmeldung erfasst')}
          restartLabel={tx('Weitere Person anmelden')}
          next={[
            { label: tx('Neuen Kurs planen'), href: '#/intents/neuer-kurs' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Die Person ist beim Kurs eingetragen und taucht in der Teilnehmerzahl auf.')}
        >
          {kursName && (
            <p className="text-sm text-muted-foreground">
              {tx`Kurs: ${kursName}`}{kursDatum ? ` · ${kursDatum}` : ''}
            </p>
          )}
        </SuccessStep>
      )}
    </IntentWizardShell>
  );
}
