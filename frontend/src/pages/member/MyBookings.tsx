import { bookingTypeLabel, bookingWhat } from '../../utils/bookingKind';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Info, MoreHorizontal, Users, X } from 'lucide-react';
import { cancelBooking, leaveWaitlist, listBookings, listWaitlist } from '../../api/bookingsApi';
import { BookingSlip } from '../../components/BookingSlip';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { GroupDialog } from '../../components/GroupDialog';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { EmptyState, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { CANCEL_BEFORE_HOURS, TODAY } from '../../config';
import { useAsync } from '../../hooks/useAsync';
import type { BookingStatus, BookingView } from '../../types';
import { ALL_STATUSES, STATUS_LABEL, bkNumber, canCancelNow, fmtRange, kzt } from '../../utils/format';
import { useT, type Key } from '../../i18n';
import { msg } from '../../i18n/messages';

export default function MyBookings() {
  const { t } = useT();
  const toast = useToast();
  const { data, error, reload } = useAsync(() => listBookings(), []);
  const waiting = useAsync(() => listWaitlist(), []);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [slip, setSlip] = useState<BookingView | null>(null);
  const [toCancel, setToCancel] = useState<BookingView | null>(null);
  const [group, setGroup] = useState<BookingView | null>(null);
  const [menuFor, setMenuFor] = useState<number | null>(null);

  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;

  const rows = data
    .filter((b) => (tab === 'upcoming' ? b.start_time >= TODAY : b.start_time < TODAY))
    .filter((b) => !status || b.status === status)
    .sort((a, b) => (tab === 'upcoming' ? a.start_time.localeCompare(b.start_time) : b.start_time.localeCompare(a.start_time)));

  const canCancel = (b: BookingView) => b.start_time >= TODAY && (b.status === 'pending' || b.status === 'confirmed');

  return (
    <div>
      <PageHeader title={t('nav.myBookings')} subtitle={t('mybook.rule', { hours: CANCEL_BEFORE_HOURS })} />
      <section className="mb-6 card-flat" aria-labelledby="waitlist-heading">
        <h2 id="waitlist-heading" className="font-display text-lg font-bold">{t('waitlist.title')}</h2>
        <p className="mb-3 text-sm text-ink/60">{t('waitlist.subtitle')}</p>
        {waiting.error ? <ErrorNote message={waiting.error} /> : waiting.loading && !waiting.data ? <Loading /> :
          !waiting.data?.length ? <p className="text-sm text-ink/50">{t('waitlist.empty')}</p> :
            <div className="space-y-2">{waiting.data.map((item) => (
              <div key={item.waitlist_id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white p-3 text-sm">
                <span className="min-w-0 flex-1">{t(`type.${item.booking_type}` as Key)} · {fmtRange(item.start_time, item.end_time)}</span>
                <span className="font-semibold">{t(item.status === 'notified' ? 'waitlist.notified' : 'waitlist.waiting')}</span>
                <button className="btn-ghost btn-sm" onClick={async () => {
                  try { await leaveWaitlist(item.waitlist_id); waiting.reload(); toast.success(t('waitlist.removed')); }
                  catch (e) { toast.error(e instanceof Error ? e.message : t('waitlist.failed')); }
                }}>{t('waitlist.remove')}</button>
              </div>
            ))}
            </div>
        }
      </section>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl border border-line bg-white p-1">
          {(['upcoming', 'past'] as const).map((tb) => (
            <button
              key={tb}
              onClick={() => setTab(tb)}
              className={`rounded-lg px-4 py-1.5 text-sm font-bold ${tab === tb ? 'bg-brand text-onaccent' : 'hover:bg-sun-soft'}`}
            >
              {t(`mybook.${tb}` as Key)}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="mb-status">
          {t('mybook.filter')}
        </label>
        <select id="mb-status" className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as BookingStatus | '')}>
          <option value="">{t('mybook.allStatuses')}</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title={status ? t(`mybook.none.${tab}.status` as Key, { status: STATUS_LABEL[status] }) : t(`mybook.none.${tab}` as Key)}
          action={
            tab === 'upcoming' ? (
              <Link to="/member/trainers" className="btn-primary">
                {t('landing.bookSession')}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((b) => (
            <div key={b.booking_id} className="card-flat flex flex-wrap items-center gap-3">
              <button className="min-w-0 flex-1 basis-full text-left sm:basis-auto" onClick={() => setSlip(b)}>
                <p className="font-bold">
                  <span className="mr-2 font-mono text-sm text-ink/50">{bkNumber(b.booking_id)}</span>
                  {bookingWhat(b)}
                  <span className="ml-2 text-xs font-normal text-ink/50">{bookingTypeLabel(b.booking_type)}</span>
                </p>
                <p className="text-sm text-ink/60">{fmtRange(b.start_time, b.end_time)}</p>
                {canCancel(b) && !canCancelNow(b.start_time) && (
                  <p className="mt-0.5 text-xs text-ink/50">{t('mybook.tooLate', { hours: CANCEL_BEFORE_HOURS })}</p>
                )}
              </button>
              <span className="text-sm font-bold">{kzt(b.price_kzt)}</span>
              <StatusBadge status={b.status} />
              <div className="flex items-center gap-1">
                {b.status === 'pending' && b.start_time >= TODAY && (
                  <Link to={`/member/pay/${b.booking_id}`} className="btn-primary btn-sm">
                    {t('mybook.pay')}
                  </Link>
                )}
                <div className="relative">
                  <button
                    className="rounded-lg p-1.5 text-ink/60 hover:bg-sun-soft hover:text-ink"
                    aria-label={t('mybook.more')}
                    aria-haspopup="menu"
                    aria-expanded={menuFor === b.booking_id}
                    onClick={() => setMenuFor(menuFor === b.booking_id ? null : b.booking_id)}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                  {menuFor === b.booking_id && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setMenuFor(null)} />
                      <div role="menu" className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-lg">
                        <MenuItem icon={<Info size={15} />} label={t('mybook.slip')} onClick={() => { setMenuFor(null); setSlip(b); }} />
                        {canCancel(b) && (
                          <MenuItem icon={<Users size={15} />} label={t('group.manage')} onClick={() => { setMenuFor(null); setGroup(b); }} />
                        )}
                        {canCancel(b) && (
                          <MenuItem
                            danger
                            icon={<X size={15} />}
                            label={t('mybook.cancel')}
                            disabled={!canCancelNow(b.start_time)}
                            title={canCancelNow(b.start_time) ? undefined : t('mybook.tooLate', { hours: CANCEL_BEFORE_HOURS })}
                            onClick={() => { setMenuFor(null); setToCancel(b); }}
                          />
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <BookingSlip booking={slip} onClose={() => setSlip(null)} />
      <GroupDialog booking={group} onClose={() => setGroup(null)} />
      <ConfirmDialog
        open={!!toCancel}
        danger
        title={toCancel ? t('mybook.cancelQ', { id: bkNumber(toCancel.booking_id) }) : ''}
        message={
          toCancel?.status === 'confirmed'
            ? t('mybook.cancelPaid')
            : t('mybook.released')
        }
        confirmLabel={t('mybook.cancelBooking')}
        onCancel={() => setToCancel(null)}
        onConfirm={async () => {
          if (!toCancel) return;
          try {
            await cancelBooking(toCancel.booking_id);
            toast.success(t('mybook.cancelled', { id: bkNumber(toCancel.booking_id) }));
            reload();
          } catch (e) {
            toast.error(e instanceof Error ? msg(e.message) : t('mybook.cancelFailed'));
          }
          setToCancel(null);
        }}
      />
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger, disabled, title }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean; disabled?: boolean; title?: string }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${disabled ? 'cursor-not-allowed opacity-40' : 'hover:bg-sun-soft'} ${danger ? 'text-rose-700' : ''}`}
    >
      {icon}
      {label}
    </button>
  );
}
