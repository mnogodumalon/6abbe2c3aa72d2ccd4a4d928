// Analyse: Kurse mit Datum → CalendarWidget (Monat/Woche/Agenda, Drag = Verschieben) ist die Arbeitsfläche;
// Hero entfällt (kein dringendes Signal), Variante split + StatCardRow, Aside: nächste Kurse (Auslastung) + neueste Anmeldungen.
// Mobil: KPI-Karten wischbar, Work-Lists vor dem Kalender (DashboardGrid-Reihenfolge).
import { useMemo, useState } from 'react';
import { addMinutes, format, isAfter, parseISO } from 'date-fns';
import { IconCalendarEvent, IconFlame, IconMoodEmpty, IconPlus, IconUserPlus, IconUsers } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatCard, StatCardRow } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { Button } from '@/components/ui/button';
import { CalendarWidget, useCalendar, type CalendarEvent, type CalendarTone } from '@/components/widgets/CalendarWidget';
import { LivingAppsService, extractRecordId } from '@/services/livingAppsService';
import { appLabel, dateFnsLocale, tx } from '@/i18n';
import { countOf } from '@/config/plan';
import { gruss, namen, undoToast, useClock } from '@/lib/polish';

type Filter = 'all' | 'upcoming' | 'almostFull' | 'empty';

const DT = "yyyy-MM-dd'T'HH:mm";

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { kursverwaltung, kursanmeldung, setKursverwaltung, fetchAll } = data;
  const crud = useEntityCrud(data);
  const enrichedKurse = crud.enriched.kursverwaltung;
  const enrichedAnmeldungen = crud.enriched.kursanmeldung;

  const clock = useClock();
  const cal = useCalendar({ initialView: 'month' });
  const [filter, setFilter] = useState<Filter>('all');

  // Anmeldungen pro Kurs
  const countByKurs = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of kursanmeldung) {
      const id = extractRecordId(a.fields.kurs);
      if (id) m.set(id, (m.get(id) ?? 0) + 1);
    }
    return m;
  }, [kursanmeldung]);

  const rows = useMemo(() => enrichedKurse
    .filter(k => !!k.fields.kursdatum)
    .map(k => {
      const start = parseISO(k.fields.kursdatum!);
      const taken = countByKurs.get(k.record_id) ?? 0;
      const max = k.fields.max_teilnehmer ?? 0;
      return { k, start, taken, max, upcoming: isAfter(start, clock), almostFull: max > 0 && taken / max >= 0.8 };
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime()), [enrichedKurse, countByKurs, clock]);

  const upcoming = rows.filter(r => r.upcoming);
  const almostFull = upcoming.filter(r => r.almostFull);
  const emptyCourses = upcoming.filter(r => r.taken === 0);

  const visible = rows.filter(r =>
    filter === 'all' ? true
      : filter === 'upcoming' ? r.upcoming
      : filter === 'almostFull' ? r.upcoming && r.almostFull
      : r.upcoming && r.taken === 0);

  const toneOf = (r: (typeof rows)[number]): CalendarTone => {
    if (!r.upcoming) return 'default';
    if (r.max > 0 && r.taken >= r.max) return 'destructive';
    if (r.almostFull) return 'warning';
    return 'primary';
  };

  const events: CalendarEvent[] = visible.map(r => ({
    id: `kurs:${r.k.record_id}`,
    start: format(r.start, DT),
    end: format(addMinutes(r.start, r.k.fields.dauer_minuten ?? 60), DT),
    title: r.k.fields.kursname ?? '',
    subtitle: `${r.taken}/${r.max || '–'} · ${r.k.kursleiterName}`,
    tone: toneOf(r),
  }));

  // Drag = Verschieben: optimistisch, PATCH im Hintergrund, Rückgängig mit Gegen-Write
  const reschedule = async (eventId: string, newStart: string) => {
    const id = eventId.split(':')[1];
    const rec = kursverwaltung.find(k => k.record_id === id);
    if (!id || !rec) return;
    const before = rec.fields.kursdatum;
    const next = newStart.slice(0, 16);
    setKursverwaltung(prev => prev.map(k => (k.record_id === id ? { ...k, fields: { ...k.fields, kursdatum: next } } : k)));
    try {
      await LivingAppsService.updateKursverwaltungEntry(id, { kursdatum: next });
      undoToast(tx`${rec.fields.kursname ?? ''} verschoben`, () => {
        setKursverwaltung(prev => prev.map(k => (k.record_id === id ? { ...k, fields: { ...k.fields, kursdatum: before } } : k)));
        void LivingAppsService.updateKursverwaltungEntry(id, { kursdatum: before }).catch(() => void fetchAll());
      });
    } catch {
      void fetchAll();
    }
  };

  // Kontextzeile
  const next = upcoming[0];
  const loc = dateFnsLocale();
  const context = next
    ? almostFull.length > 0
      ? tx`Als Nächstes: ${next.k.fields.kursname ?? ''} mit ${next.k.kursleiterName} (${format(next.start, 'EEE HH:mm', { locale: loc })}) — ${namen(almostFull.map(r => r.k.fields.kursname ?? ''))} fast ausgebucht.`
      : tx`Als Nächstes: ${next.k.fields.kursname ?? ''} mit ${next.k.kursleiterName} (${format(next.start, 'EEE HH:mm', { locale: loc })}) — ${countOf('kursverwaltung', upcoming.length, appLabel('kursverwaltung'))} stehen an.`
    : tx`Aktuell sind keine kommenden Kurse geplant.`;

  const canCreateKurs = crud.kursverwaltung.canWrite;
  const canCreateAnm = crud.kursanmeldung.canWrite;
  const toggle = (f: Filter) => setFilter(cur => (cur === f ? 'all' : f));

  const totalSeats = upcoming.reduce((s, r) => s + r.max, 0);
  const takenSeats = upcoming.reduce((s, r) => s + r.taken, 0);
  const newest = [...enrichedAnmeldungen]
    .sort((a, b) => (b.createdat ?? '').localeCompare(a.createdat ?? ''))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        {canCreateKurs && rows.length > 0 && (
          <Button onClick={() => crud.kursverwaltung.openCreate({})}>
            <IconPlus size={16} className="shrink-0" />
            {tx('Neuer Kurs')}
          </Button>
        )}
      </div>

      <DashboardGrid
        variant="split"
        hero={kursverwaltung.length === 0 && (
          <HeroBanner
            icon={<IconMoodEmpty size={48} />}
            action={{ label: tx('Ersten Kurs anlegen'), onClick: () => crud.kursverwaltung.openCreate({}) }}
          >
            {tx('Noch kein Kurs im Plan — lege deinen ersten Yoga-Kurs an und nimm Anmeldungen entgegen.')}
          </HeroBanner>
        )}
        kpis={kursverwaltung.length > 0 && (
          <StatCardRow>
            <StatCard
              title={tx('Kommende Kurse')}
              value={upcoming.length}
              description={tx`${takenSeats} von ${totalSeats} Plätzen belegt`}
              icon={<IconCalendarEvent size={18} className="text-muted-foreground" />}
              onClick={() => toggle('upcoming')}
              active={filter === 'upcoming'}
            />
            <StatCard
              title={tx('Fast ausgebucht')}
              value={almostFull.length}
              description={almostFull.length > 0 ? tx('Ab 80 % belegt') : tx('Noch überall Platz')}
              icon={<IconFlame size={18} className="text-muted-foreground" />}
              tone={almostFull.length > 0 ? 'warning' : 'default'}
              onClick={() => toggle('almostFull')}
              active={filter === 'almostFull'}
            />
            <StatCard
              title={tx('Ohne Anmeldung')}
              value={emptyCourses.length}
              description={emptyCourses.length > 0 ? tx('Noch bewerben') : tx('Alle Kurse haben Anmeldungen')}
              icon={<IconUsers size={18} className="text-muted-foreground" />}
              onClick={() => toggle('empty')}
              active={filter === 'empty'}
            />
          </StatCardRow>
        )}
        aside={
          <>
            <WorkList
              title={tx('Nächste Kurse')}
              icon={<IconCalendarEvent size={16} />}
              items={upcoming.slice(0, 5).map(r => ({
                id: r.k.record_id,
                title: r.k.fields.kursname ?? '',
                secondLine: (
                  <>
                    <span className={r.almostFull ? 'font-medium text-amber-600' : 'font-medium'}>
                      {r.taken}/{r.max || '–'}
                    </span>
                    <span className="text-muted-foreground"> · {format(r.start, 'EEE d.M. HH:mm', { locale: loc })} · {r.k.kursleiterName}</span>
                  </>
                ),
                action: canCreateAnm
                  ? { label: tx('+ Anmeldung'), onClick: () => crud.kursanmeldung.openCreate({ kurs: r.k.record_id }) }
                  : undefined,
              }))}
              onItemClick={id => {
                const rec = enrichedKurse.find(k => k.record_id === id);
                if (rec) crud.kursverwaltung.openDetail(rec);
              }}
              empty={{
                text: tx('Keine kommenden Kurse geplant.'),
                action: canCreateKurs ? { label: tx('Neuer Kurs'), onClick: () => crud.kursverwaltung.openCreate({}) } : undefined,
              }}
            />
            <WorkList
              title={tx('Neueste Anmeldungen')}
              icon={<IconUserPlus size={16} />}
              items={newest.map(a => ({
                id: a.record_id,
                title: `${a.fields.teilnehmer_vorname ?? ''} ${a.fields.teilnehmer_nachname ?? ''}`.trim(),
                secondLine: (
                  <span className="text-muted-foreground">
                    {a.kursName}{a.fields.erfahrungslevel ? ` · ${a.fields.erfahrungslevel.label}` : ''}
                  </span>
                ),
              }))}
              onItemClick={id => {
                const rec = enrichedAnmeldungen.find(a => a.record_id === id);
                if (rec) crud.kursanmeldung.openDetail(rec);
              }}
              empty={{
                text: tx('Noch keine Anmeldungen eingegangen.'),
                action: canCreateAnm ? { label: tx('Anmeldung erfassen'), onClick: () => crud.kursanmeldung.openCreate({}) } : undefined,
              }}
            />
          </>
        }
        primary={
          <CalendarWidget
            events={events}
            view={cal.view}
            referenceDate={cal.cursor}
            locale={loc}
            onViewChange={cal.setView}
            onCursorChange={cal.setCursor}
            onEventClick={ev => {
              const rec = enrichedKurse.find(k => k.record_id === ev.id.split(':')[1]);
              if (rec) crud.kursverwaltung.openDetail(rec);
            }}
            onEventDrop={reschedule}
            onEmptyClick={canCreateKurs ? date => crud.kursverwaltung.openCreate({ kursdatum: format(date, DT) }) : undefined}
          />
        }
      />
      {crud.surfaces}
    </div>
  );
}
