import { useEffect, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { createBooking, getTakenHours, joinWaitlist } from '../../api/bookingsApi';
import type { Suggestion } from '../../api/ApiError';
import { getTrainerAvailability, listTrainers } from '../../api/trainersApi';
import { CLOSE_HOUR, OPEN_HOUR, TODAY_DATE } from '../../config';
import { useAsync } from '../../hooks/useAsync';
import { AvailabilityChip } from '../../pages/trainer/common';
import type { BookingView } from '../../types';
import { addDaysStr, fmtDate, hourLabel, hourOf, kzt, mk } from '../../utils/format';
import { SlotPicker } from '../SlotPicker';
import { EmptyState, ErrorNote, Loading } from '../ui';
import { BookingError } from './BookingError';
import { useT } from '../../i18n';
import { specializationLabel } from '../../data/gymData';
import { useToast } from '../Toast';

const HOURS = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, i) => OPEN_HOUR + i); // 07..21

/** Book a 60-minute session. Used by members (self) and reception (memberId given). */
export function TrainerBooking({ memberId, onBooked }: { memberId?: number; onBooked: (b: BookingView) => void }) {
  const { t } = useT();
  const toast = useToast();
  const trainers = useAsync(() => listTrainers(), []);
  const availability = useAsync(
    () => Promise.all((trainers.data ?? []).map(async (trainer) => [trainer.trainer_id, await getTrainerAvailability(trainer.trainer_id)] as const)),
    [trainers.data],
  );
  const availabilityByTrainer = new Map(availability.data ?? []);
  const [trainerId, setTrainerId] = useState<number | null>(null);
  const [date, setDate] = useState(TODAY_DATE);
  const [hour, setHour] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const [takenHours, setTakenHours] = useState<number[]>([]);
  const [takenLoading, setTakenLoading] = useState(false);
  const [takenError, setTakenError] = useState<string | null>(null);
  const [availabilityVersion, setAvailabilityVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setAvailabilityVersion((version) => version + 1);
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    let current = true;
    if (!trainerId) {
      setTakenHours([]);
      setTakenLoading(false);
      setTakenError(null);
      return () => { current = false; };
    }
    if (availabilityByTrainer.get(trainerId)?.state === 'off') {
      setTakenHours(HOURS);
      setTakenLoading(false);
      setTakenError(null);
      return () => { current = false; };
    }
    setTakenHours([]);
    setTakenLoading(true);
    setTakenError(null);
    getTakenHours('trainer', trainerId, date, memberId)
      .then((hours) => { if (current) setTakenHours(hours); })
      .catch((cause: unknown) => { if (current) setTakenError(cause instanceof Error ? cause.message : String(cause)); })
      .finally(() => { if (current) setTakenLoading(false); });
    return () => { current = false; };
  }, [trainerId, date, memberId, availability.data, availabilityVersion]);
  const trainer = trainers.data?.find((t) => t.trainer_id === trainerId);

  const submit = async () => {
    if (!trainer || hour === null) return;
    setBusy(true);
    setError(null);
    try {
      const b = await createBooking({
        booking_type: 'training',
        member_id: memberId,
        trainer_id: trainer.trainer_id,
        start_time: mk(date, hour),
        end_time: mk(date, hour + 1),
      });
      onBooked(b);
    } catch (e) {
      setError(e);
      setTakenHours([]);
      setTakenLoading(true);
      setTakenError(null);
      setAvailabilityVersion((version) => version + 1);
      setHour(null);
    } finally {
      setBusy(false);
    }
  };

  const pick = (s: Suggestion) => {
    setError(null);
    setHour(hourOf(s.start_time));
  };

  if (trainers.loading && !trainers.data) return <Loading />;
  if (trainers.error) return <ErrorNote message={trainers.error} />;
  if (!trainers.data?.length) return <EmptyState title={t('tb.noTrainers')} text={t('tb.checkLater')} />;
  if (availability.error) return <ErrorNote message={availability.error} />;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
      <div>
        <p className="label">{t('tb.step1')}</p>
        <div className="space-y-3">
          {trainers.data.map((tr) => (
            <button
              key={tr.trainer_id}
              onClick={() => {
                if (tr.trainer_id !== trainerId) {
                  setTakenHours([]);
                  setTakenLoading(true);
                  setTakenError(null);
                }
                setTrainerId(tr.trainer_id);
                setHour(null);
                setError(null);
              }}
              className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left transition ${
                trainerId === tr.trainer_id ? 'border-line bg-sun shadow-hard' : 'border-ink/20 bg-white hover:border-line'
              }`}
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-onaccent">
                <Dumbbell className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-bold">{tr.full_name}</span>
                <span className="block text-sm text-ink/60">{specializationLabel(tr.specialization)}</span>
                {availabilityByTrainer.has(tr.trainer_id) && (
                  <span className="mt-2 inline-flex">
                    <AvailabilityChip state={availabilityByTrainer.get(tr.trainer_id)!.state} />
                  </span>
                )}
              </span>
              <span className="text-right text-sm font-bold">
                {kzt(tr.session_price_kzt)}
                <span className="block text-xs font-normal text-ink/50">{t('tb.perHour')}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        {!trainer ? (
          <EmptyState title={t('tb.pickFirst')} text={t('tb.pickFirstText')} />
        ) : (
          <div className="space-y-5">
            <div>
              <label className="label" htmlFor="tb-date">
                {t('tb.step2')}
              </label>
              <input
                id="tb-date"
                type="date"
                className="input max-w-xs"
                value={date}
                min={TODAY_DATE}
                max={addDaysStr(TODAY_DATE, 90)}
                onChange={(e) => {
                  if (e.target.value) {
                    setTakenHours([]);
                    setTakenLoading(true);
                    setTakenError(null);
                    setDate(e.target.value);
                    setHour(null);
                    setError(null);
                  }
                }}
              />
            </div>
            <div>
              <p className="label">{t('tb.step3')}</p>
              {takenLoading ? (
                <p className="text-sm text-ink/60">{t('tb.checking')}</p>
              ) : takenError ? (
                <ErrorNote message={takenError} />
              ) : (
                <SlotPicker date={date} hours={HOURS} taken={takenHours} selected={hour} onSelect={setHour}
                  onWaitlist={!memberId && trainerId && availabilityByTrainer.get(trainerId)?.state === 'available' ? async (h) => {
                    try {
                      await joinWaitlist({ booking_type: 'training', trainer_id: trainerId, hall_id: null, start_time: mk(date, h), end_time: mk(date, h + 1) });
                      toast.success(t('waitlist.joined'));
                    } catch (e) { toast.error(e instanceof Error ? e.message : t('waitlist.failed')); }
                  } : undefined}
                />
              )}
              <p className="mt-2 text-xs text-ink/50">{t('tb.striped', { hours: `${hourLabel(OPEN_HOUR)}–${hourLabel(CLOSE_HOUR)}` })}</p>
            </div>
            <BookingError error={error} onPick={pick} />
            <div className="rounded-xl bg-cream p-4 text-sm">
              {hour === null ? (
                <span className="text-ink/60">{t('tb.selectTime')}</span>
              ) : (
                <>
                  <p className="font-bold">
                    {trainer.full_name} · {fmtDate(date)}
                  </p>
                  <p>
                    {hourLabel(hour)} – {hourLabel(hour + 1)} · <b>{kzt(trainer.session_price_kzt)}</b>
                  </p>
                  <p className="mt-1 text-xs text-ink/60">{t('tb.pendingNote')}</p>
                </>
              )}
            </div>
            <button className="btn-primary w-full sm:w-auto" disabled={hour === null || busy || takenLoading || Boolean(takenError)} onClick={submit}>
              {busy ? t('tb.reserving') : t('tb.reserve')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
