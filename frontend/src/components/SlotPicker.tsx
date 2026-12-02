import { TODAY } from '../config';
import { hourLabel, mk } from '../utils/format';
import { useT } from '../i18n';

interface Props {
  date: string;
  hours: number[]; // start hours to show
  taken: number[];
  selected?: number | null;
  range?: [number, number] | null; // highlight [start, end) hours (hall rental)
  onSelect?: (hour: number) => void;
  onWaitlist?: (hour: number) => void;
}

/** Grid of hourly slots. Taken + past slots are disabled; pass no onSelect for a read-only view. */
export function SlotPicker({ date, hours, taken, selected, range, onSelect, onWaitlist }: Props) {
  const { t } = useT();
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {hours.map((h) => {
        const isTaken = taken.includes(h);
        const isPast = mk(date, h) < TODAY;
        const inRange = range ? h >= range[0] && h < range[1] : false;
        const isSel = selected === h || inRange;
        const disabled = (isTaken ? !onWaitlist : !onSelect) || isPast;
        let style = 'border-ink/20 bg-white hover:border-brand hover:bg-brand-soft';
        if (isSel) style = 'border-line bg-brand text-onaccent shadow-hard-sm';
        else if (isTaken) style = 'border-ink/10 bg-[repeating-linear-gradient(45deg,rgb(var(--ink)/0.06),rgb(var(--ink)/0.06)_6px,transparent_6px,transparent_12px)] text-ink/40 line-through';
        else if (isPast) style = 'border-ink/10 bg-slate-100 text-ink/30';
        else if (!onSelect) style = 'border-mint/50 bg-mint-soft text-mint-dark';
        return (
          <button
            key={h}
            type="button"
            disabled={disabled && !isSel}
            onClick={() => isTaken ? onWaitlist?.(h) : onSelect?.(h)}
            title={isTaken ? (onWaitlist ? t('waitlist.joinSlot') : t('slot.taken')) : isPast ? t('slot.past') : t('slot.free')}
            className={`rounded-xl border px-2 py-2 text-sm font-bold transition ${style} ${
              disabled && !isSel ? 'cursor-not-allowed' : isTaken && onWaitlist ? 'cursor-pointer hover:border-brand hover:text-ink' : ''
            }`}
          >
            {hourLabel(h)}
          </button>
        );
      })}
      {onWaitlist && <p className="col-span-full text-xs text-ink/60">{t('waitlist.tapBooked')}</p>}
    </div>
  );
}
