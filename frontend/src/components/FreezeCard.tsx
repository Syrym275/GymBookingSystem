import { useState, type FormEvent } from 'react';
import { Snowflake } from 'lucide-react';
import { endFreeze, freezeMembership, getFreezes, type FreezeOverview, type MembershipFreeze } from '../api/membersApi';
import { useAsync } from '../hooks/useAsync';
import { addDaysStr, fmtDate } from '../utils/format';
import { useToast } from './Toast';
import { ErrorNote, Loading } from './ui';
import { tp, useT } from '../i18n';

const daysBetween = (from: string, to: string) =>
  Math.round((new Date(`${to}T00:00`).getTime() - new Date(`${from}T00:00`).getTime()) / 86_400_000);
const minDate = (a: string, b: string) => (a < b ? a : b);

/**
 * Membership freeze on the member's profile: 7–21 days, the end date moves forward by the same days.
 * The rules live in the backend (app/freezes.py); this card shows them and sends the request.
 * `onChange` reloads the profile, whose end date the freeze changes.
 */
export function FreezeCard({ memberId, onChange }: { memberId: number; onChange: () => void }) {
  const { t } = useT();
  const { data, error, reload } = useAsync(() => getFreezes(memberId), [memberId]);

  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;

  const changed = () => {
    reload();
    onChange();
  };

  return (
    <section className="card max-w-xl space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <Snowflake className="h-5 w-5 text-brand-dark" /> {t('freeze.title')}
        </h2>
        <p className="mt-1 text-sm text-ink/60">{t('freeze.sub', { min: data.min_days, max: data.max_days })}</p>
      </div>
      <p className="text-sm">
        {t('freeze.left', { left: data.remaining, total: data.allowed })}
      </p>

      {data.current ? (
        <CurrentFreeze data={data} freeze={data.current} memberId={memberId} onChange={changed} />
      ) : data.membership_expires_on < data.today ? (
        <p className="rounded-xl border border-line bg-white p-3 text-sm">{t('freeze.expired')}</p>
      ) : data.remaining <= 0 ? (
        <p className="rounded-xl border border-line bg-white p-3 text-sm">{t('freeze.usedUp')}</p>
      ) : (
        <FreezeForm data={data} memberId={memberId} onChange={changed} />
      )}

      {data.history.some((f) => f !== data.current) && (
        <div>
          <h3 className="text-sm font-bold">{t('freeze.history')}</h3>
          <ul className="mt-2 divide-y divide-ink/10 text-sm">
            {data.history
              .filter((f) => f !== data.current)
              .map((f) => (
                <li key={f.freeze_id} className="flex justify-between gap-4 py-2">
                  <span>
                    {fmtDate(f.starts_on)} – {fmtDate(f.ends_on)}
                  </span>
                  <span className="text-ink/60">
                    {f.state === 'cancelled' ? t('freeze.state.cancelled') : tp('unit.days', f.days)}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function CurrentFreeze({
  data,
  freeze,
  memberId,
  onChange,
}: {
  data: FreezeOverview;
  freeze: MembershipFreeze;
  memberId: number;
  onChange: () => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = freeze.state === 'active';
  // Ending a running freeze makes it stop yesterday, so every day from today on comes back.
  const daysBack = running ? daysBetween(data.today, freeze.ends_on) + 1 : freeze.days;

  const onEnd = async () => {
    setBusy(true);
    setError(null);
    try {
      await endFreeze(memberId, freeze.freeze_id);
      toast.success(running ? t('freeze.endedToast') : t('freeze.cancelledToast'));
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.saveFailed'));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-brand bg-brand-soft p-4 text-sm">
      <p className="font-bold">
        {running
          ? t('freeze.runningUntil', { to: fmtDate(freeze.ends_on) })
          : t('freeze.planned', { from: fmtDate(freeze.starts_on), to: fmtDate(freeze.ends_on) })}
      </p>
      <p className="text-ink/70">{running ? t('freeze.runningHint') : t('freeze.plannedHint')}</p>
      {error && <ErrorNote message={error} />}
      {confirming ? (
        <div className="space-y-2">
          <p>
            {running
              ? t('freeze.confirmEnd', { days: tp('unit.days', daysBack) })
              : t('freeze.confirmCancel', { days: tp('unit.days', daysBack) })}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary min-h-[44px]" disabled={busy} onClick={onEnd}>
              {busy ? t('common.saving') : running ? t('freeze.endNow') : t('freeze.cancel')}
            </button>
            <button type="button" className="btn-secondary min-h-[44px]" disabled={busy} onClick={() => setConfirming(false)}>
              {t('freeze.keep')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-secondary min-h-[44px]" onClick={() => setConfirming(true)}>
          {running ? t('freeze.endNow') : t('freeze.cancel')}
        </button>
      )}
    </div>
  );
}

function FreezeForm({ data, memberId, onChange }: { data: FreezeOverview; memberId: number; onChange: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [startsOn, setStartsOn] = useState(data.today);
  const [days, setDays] = useState(data.min_days);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Today up to 30 days ahead, and no later than the membership end date.
  const latestStart = minDate(addDaysStr(data.today, data.max_start_ahead_days), data.membership_expires_on);
  const lengths = Array.from({ length: data.max_days - data.min_days + 1 }, (_, i) => data.min_days + i);
  const valid = startsOn >= data.today && startsOn <= latestStart;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return setError(t('freeze.badStart', { to: fmtDate(latestStart) }));
    setBusy(true);
    setError(null);
    try {
      await freezeMembership(memberId, startsOn, days);
      toast.success(t('freeze.doneToast'));
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.saveFailed'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="freeze_start">
            {t('freeze.start')}
          </label>
          <input
            id="freeze_start"
            type="date"
            required
            className="input min-h-[44px]"
            min={data.today}
            max={latestStart}
            value={startsOn}
            onChange={(e) => setStartsOn(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="freeze_days">
            {t('freeze.length')}
          </label>
          <select
            id="freeze_days"
            className="input min-h-[44px]"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {lengths.map((n) => (
              <option key={n} value={n}>
                {tp('unit.days', n)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {valid && (
        <p className="text-sm text-ink/70">
          {t('freeze.preview', {
            from: fmtDate(startsOn),
            to: fmtDate(addDaysStr(startsOn, days - 1)),
            until: fmtDate(addDaysStr(data.membership_expires_on, days)),
          })}
        </p>
      )}
      <p className="text-xs text-ink/60">{t('freeze.rules')}</p>
      {error && <ErrorNote message={error} />}
      <button className="btn-primary min-h-[44px]" disabled={busy}>
        {busy ? t('common.saving') : t('freeze.submit')}
      </button>
    </form>
  );
}
