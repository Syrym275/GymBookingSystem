import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CreditCard, Smartphone, Timer, Wifi } from 'lucide-react';
import { cancelBooking, expireBooking, getBooking } from '../../api/bookingsApi';
import { payBooking } from '../../api/paymentsApi';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { EmptyState, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { PaymentMethod } from '../../types';
import { bkNumber, canCancelNow, fmtDate, kzt, pad, timeOf } from '../../utils/format';
import { CANCEL_BEFORE_HOURS } from '../../config';
import { useT, type Key } from '../../i18n';
import { msg } from '../../i18n/messages';
import { STATUS_LABEL } from '../../utils/format';

// Text: pay.method.<id> / pay.method.<id>.hint
const METHODS: { id: PaymentMethod; icon: JSX.Element }[] = [
  { id: 'card', icon: <CreditCard className="h-5 w-5" /> },
  { id: 'nfc', icon: <Wifi className="h-5 w-5" /> },
  { id: 'app', icon: <Smartphone className="h-5 w-5" /> },
];

export default function Payment() {
  const { t } = useT();
  const { bookingId } = useParams();
  const id = Number(bookingId);
  const navigate = useNavigate();
  const toast = useToast();
  const booking = useAsync(() => getBooking(id), [id]);

  const [method, setMethod] = useState<PaymentMethod>('card');
  const [simulateDecline, setSimulateDecline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [declined, setDeclined] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  // Hold countdown to payment_expires_at (sent by the API with its timezone offset).
  const [secondsLeft, setSecondsLeft] = useState(0);
  const pending = booking.data?.status === 'pending';

  useEffect(() => {
    const deadline = booking.data?.payment_expires_at;
    if (!pending || !deadline) return;

    let timer: ReturnType<typeof setInterval> | undefined;
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((new Date(deadline).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        clearInterval(timer);
        void expireBooking(id).catch(() => undefined).then(booking.reload);
      }
      return remaining;
    };

    if (updateCountdown() === 0) return;
    timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [pending, booking.data?.payment_expires_at, id]);

  if (booking.error) return <ErrorNote message={booking.error} />;
  if (!booking.data) return <Loading />;
  const b = booking.data;

  if (!pending) {
    return (
      <div>
        <PageHeader title={t('pay.for', { id: bkNumber(b.booking_id) })} />
        <EmptyState
          title={b.status === 'expired' ? t('pay.holdRanOut') : b.paid ? t('pay.alreadyPaid') : t('pay.bookingIs', { status: STATUS_LABEL[b.status].toLowerCase() })}
          text={b.status === 'expired' ? t('pay.released') : undefined}
          action={
            <Link className="btn-primary" to={b.paid ? `/member/confirmation/${b.booking_id}` : '/member/bookings'}>
              {b.paid ? t('pay.viewConfirmation') : t('pay.goBookings')}
            </Link>
          }
        />
      </div>
    );
  }

  const pay = async () => {
    setBusy(true);
    setError(null);
    setDeclined(null);
    try {
      const res = await payBooking(id, method, simulateDecline ? 'decline' : 'approve');
      if (res.payment.payment_status === 'declined') {
        setDeclined(res.payment.provider_txn_ref);
      } else {
        toast.success(t('pay.approved'));
        navigate(`/member/confirmation/${id}`, { replace: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('pay.failed'));
      booking.reload();
    } finally {
      setBusy(false);
    }
  };

  const mm = pad(Math.floor(secondsLeft / 60));
  const ss = pad(secondsLeft % 60);

  return (
    <div>
      <PageHeader title={t('pay.title')} subtitle={t('pay.sub')} />
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="card space-y-5">
          <div className={`flex items-center gap-3 rounded-xl border border-line p-3 ${secondsLeft < 120 ? 'bg-berry-soft' : 'bg-sun-soft'}`}>
            <Timer className="h-6 w-6" />
            <div>
              <p className="font-display text-2xl font-extrabold tabular-nums">
                {mm}:{ss}
              </p>
              <p className="text-xs text-ink/70">{t('pay.left')}</p>
            </div>
          </div>

          <div>
            <p className="label">{t('pay.method')}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {METHODS.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMethod(m.id)}
                  aria-pressed={method === m.id}
                  className={`rounded-xl border p-3 text-left transition ${
                    method === m.id ? 'border-line bg-mint-soft shadow-hard-sm' : 'border-ink/20 bg-white hover:border-line'
                  }`}
                >
                  {m.icon}
                  <span className="mt-1 block text-sm font-bold">{t(`pay.method.${m.id}` as Key)}</span>
                  <span className="block text-xs text-ink/60">{t(`pay.method.${m.id}.hint` as Key)}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-cream p-3 text-sm">
            <input type="checkbox" checked={simulateDecline} onChange={(e) => setSimulateDecline(e.target.checked)} className="h-4 w-4 accent-brand" />
            <span>
              <b>{t('pay.demo')}</b> {t('pay.simulate')}
            </span>
          </label>

          {declined && (
            <ErrorNote message={t('pay.declined', { ref: declined })} />
          )}
          {error && <ErrorNote message={error} />}

          <div className="flex flex-wrap gap-3">
            <button className="btn-primary" onClick={pay} disabled={busy}>
              {busy ? t('pay.processing') : t('pay.payAmount', { amount: kzt(b.price_kzt) })}
            </button>
            <button
              className="btn-ghost disabled:cursor-not-allowed disabled:opacity-40"
              onClick={() => setConfirmCancel(true)}
              disabled={busy || !canCancelNow(b.start_time)}
            >
              {t('mybook.cancelBooking')}
            </button>
          </div>
          {!canCancelNow(b.start_time) && <p className="text-xs text-ink/60">{t('mybook.tooLateUnpaid', { hours: CANCEL_BEFORE_HOURS })}</p>}
        </div>

        <div className="card h-fit bg-sun-soft/60">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-extrabold">{bkNumber(b.booking_id)}</h2>
            <StatusBadge status={b.status} />
          </div>
          <dl className="space-y-2 text-sm">
            {b.hall_name && (
              <div className="flex justify-between gap-3">
                <dt className="text-ink/60">{t('table.hall')}</dt>
                <dd className="font-bold">{b.hall_name}</dd>
              </div>
            )}
            {b.trainer_name && (
              <div className="flex justify-between gap-3">
                <dt className="text-ink/60">{t('role.trainer')}</dt>
                <dd className="font-bold">{b.trainer_name}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-ink/60">{t('slip.date')}</dt>
              <dd className="font-bold">{fmtDate(b.start_time)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink/60">{t('slip.time')}</dt>
              <dd className="font-bold">
                {timeOf(b.start_time)} – {timeOf(b.end_time)}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-dashed border-ink/20 pt-2 text-base">
              <dt className="font-bold">{t('pay.total')}</dt>
              <dd className="font-display text-xl font-extrabold text-brand-dark">{kzt(b.price_kzt)}</dd>
            </div>
          </dl>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        danger
        title={t('pay.cancelQ')}
        message={t('mybook.released')}
        confirmLabel={t('mybook.cancelBooking')}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={async () => {
          try {
            await cancelBooking(id);
            toast.success(t('pay.cancelled'));
            navigate('/member/bookings', { replace: true });
          } catch (e) {
            toast.error(e instanceof Error ? msg(e.message) : t('mybook.cancelFailed'));
            setConfirmCancel(false);
          }
        }}
      />
    </div>
  );
}
