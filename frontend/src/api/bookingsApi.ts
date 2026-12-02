import type { Booking, BookingStatus, BookingType, BookingView, Payment } from '../types';
import { bkNumber, dateOf } from '../utils/format';
import { ApiError } from './ApiError';
import { api } from './http';
import { requireUser } from './session';

export interface BookingFilters {
  from?: string; // date
  to?: string; // date
  statuses?: BookingStatus[];
  paid?: 'paid' | 'unpaid' | '';
  type?: BookingType | '';
  trainer_id?: number;
  hall_id?: number;
  member_id?: number;
  q?: string; // member name, phone or BK number
}

export interface NewBookingInput {
  booking_type: BookingType;
  member_id?: number; // receptionist / admin only; members always book for themselves
  trainer_id?: number;
  hall_id?: number;
  start_time: string;
  end_time: string;
}

export interface WaitlistItem {
  waitlist_id: number;
  booking_type: BookingType;
  trainer_id: number | null;
  hall_id: number | null;
  start_time: string;
  end_time: string;
  status: 'waiting' | 'notified';
  created_at: string;
  notified_at: string | null;
}

export async function listWaitlist(): Promise<WaitlistItem[]> {
  return api<WaitlistItem[]>('/waitlist', 'Could not load waitlist.');
}

export async function joinWaitlist(input: Omit<WaitlistItem, 'waitlist_id' | 'status' | 'created_at' | 'notified_at'>): Promise<WaitlistItem> {
  return api<WaitlistItem>('/waitlist', 'Could not join waitlist.', { method: 'POST', body: input });
}

export async function leaveWaitlist(id: number): Promise<void> {
  await api<void>(`/waitlist/${id}`, 'Could not leave waitlist.', { method: 'DELETE' });
}

export interface BackendBooking extends Booking {
  payment_expires_at: string | null;
  member_name?: string | null;
  member_phone?: string | null;
  member_membership_plan?: BookingView['member']['membership_plan'] | null;
  member_membership_expires_on?: string | null;
  trainer_name?: string | null;
  hall_name?: string | null;
  /** Admin list only. */
  member_email?: string | null;
  payment?: Payment | null;
}

export function backendBookingToView(booking: BackendBooking): BookingView {
  return {
    ...booking,
    member_id: booking.member_id,
    member: {
      member_id: booking.member_id,
      full_name: booking.member_name ?? 'Member',
      phone: booking.member_phone ?? undefined,
      membership_plan: booking.member_membership_plan ?? undefined,
      membership_expires_on: booking.member_membership_expires_on ?? undefined,
      email: booking.member_email ?? undefined,
    },
    trainer_name: booking.trainer_name ?? null,
    hall_name: booking.hall_name ?? null,
    paid: ['confirmed', 'completed', 'no_show'].includes(booking.status),
  };
}

export async function listBookings(f: BookingFilters = {}): Promise<BookingView[]> {
  const current = requireUser();
  const query = new URLSearchParams();
  if (current.role === 'member') query.set('member_id', String(current.member_id));
  if (current.role === 'trainer') query.set('trainer_id', String(current.trainer_id));
  const encodedQuery = query.toString();
  const suffix = encodedQuery ? `?${encodedQuery}` : '';
  // The admin list adds member emails and the latest payment attempt to every row.
  const response = await fetch(current.role === 'admin' ? '/api/admin/bookings' : `/api/bookings${suffix}`);

  const data = await response.json();

  if (!response.ok) {
    throw new ApiError(
      'VALIDATION',
      typeof data.detail === 'string'
        ? data.detail
        : 'Could not load bookings.',
    );
  }

  let rows = (data as BackendBooking[]).map(backendBookingToView);

  if (f.from) {
    rows = rows.filter((booking) => dateOf(booking.start_time) >= f.from!);
  }

  if (f.to) {
    rows = rows.filter((booking) => dateOf(booking.start_time) <= f.to!);
  }

  if (f.statuses?.length) {
    rows = rows.filter((booking) =>
      f.statuses!.includes(booking.status),
    );
  }

  if (f.type) {
    rows = rows.filter(
      (booking) => booking.booking_type === f.type,
    );
  }

  if (f.trainer_id) rows = rows.filter((booking) => booking.trainer_id === f.trainer_id);
  if (f.hall_id) rows = rows.filter((booking) => booking.hall_id === f.hall_id);
  if (f.member_id) rows = rows.filter((booking) => booking.member_id === f.member_id);
  if (f.q?.trim()) {
    const needle = f.q.trim().toLowerCase();
    rows = rows.filter((booking) =>
      bkNumber(booking.booking_id).toLowerCase().includes(needle) ||
      String(booking.booking_id) === needle ||
      booking.member.full_name.toLowerCase().includes(needle) ||
      (booking.member.phone ?? '').replace(/\s/g, '').includes(needle.replace(/\s/g, '')),
    );
  }

  if (f.paid === 'paid') {
    rows = rows.filter((booking) => booking.paid);
  }

  if (f.paid === 'unpaid') {
    rows = rows.filter((booking) => booking.status === 'pending');
  }

  rows.sort(
    (a, b) =>
      a.start_time.localeCompare(b.start_time) ||
      a.booking_id - b.booking_id,
  );

  return rows;
}

export async function getBooking(id: number): Promise<BookingView> {
  const response = await fetch(`/api/bookings/${id}`);
  let data: { detail?: unknown } & Partial<BackendBooking>;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      'VALIDATION',
      `Booking service returned an invalid response (HTTP ${response.status}). Check the backend log.`,
    );
  }

  if (!response.ok) {
    throw new ApiError(
      response.status === 404 ? 'NOT_FOUND' : 'VALIDATION',
      typeof data.detail === 'string'
        ? data.detail
        : 'Could not load booking.',
    );
  }

  return backendBookingToView(data as BackendBooking);
}

/** Read joined details after a successful write that returns only booking fields. */
export async function loadSavedBookingDetails(booking: BackendBooking): Promise<BookingView> {
  try {
    return await getBooking(booking.booking_id);
  } catch {
    // The write has already succeeded. A failed refresh must not encourage a
    // duplicate booking/payment. Keep its real response, without demo lookups.
    return backendBookingToView(booking);
  }
}

/** Hours (07..21) whose [h, h+1) window is blocked for a trainer or hall on a date. */
export async function getTakenHours(kind: 'trainer' | 'hall', id: number, date: string, memberId?: number): Promise<number[]> {
  const viewer = requireUser();
  const params = new URLSearchParams({
    booking_type: kind === 'trainer' ? 'training' : 'hall_rental',
    resource_id: String(id),
    date,
  });
  const effectiveMemberId = memberId ?? (viewer.role === 'member' ? viewer.member_id : undefined);
  if (effectiveMemberId) params.set('member_id', String(effectiveMemberId));
  let response: Response;
  try {
    response = await fetch(`/api/bookings/availability?${params}`);
  } catch {
    throw new ApiError('VALIDATION', 'Could not load availability. Check the backend connection and try again.');
  }
  let data: { detail?: unknown; taken_hours?: number[] };
  try {
    data = await response.json();
  } catch {
    throw new ApiError('VALIDATION', 'The availability service returned an invalid response.');
  }
  if (!response.ok) {
    throw new ApiError('VALIDATION', typeof data.detail === 'string' ? data.detail : 'Could not load availability.');
  }
  return Array.isArray(data.taken_hours) ? data.taken_hours : [];
}

// ---- writes ----------------------------------------------------------------

export async function createBooking(
  input: NewBookingInput,
): Promise<BookingView> {
  const viewer = requireUser(['member', 'receptionist', 'admin']);

  const memberId =
    viewer.role === 'member'
      ? viewer.member_id
      : input.member_id;

  if (!memberId) {
    throw new ApiError('VALIDATION', 'Please choose a member first.');
  }

  const response = await fetch('/api/bookings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...input,
      member_id: memberId,
    }),
  });

  let data: { detail?: unknown } & Partial<BackendBooking>;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      'VALIDATION',
      `Booking service returned an invalid response (HTTP ${response.status}). Check the backend log.`,
    );
  }

  if (!response.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : 'Could not create booking.';
    const normalizedDetail = detail.toLowerCase();
    const code = response.status === 404
      ? 'NOT_FOUND'
      : response.status === 409 && normalizedDetail.includes('unpaid')
        ? 'GB001'
        : response.status === 409 && normalizedDetail.includes('membership')
          ? 'GB002'
          : response.status === 409
            ? '23P01'
            : 'VALIDATION';

    throw new ApiError(code, detail);
  }

  return loadSavedBookingDetails(data as BackendBooking);
}


export async function cancelBooking(id: number): Promise<BookingView> {
  const response = await fetch(`/api/bookings/${id}/cancel`, {
    method: 'POST',
  });

  const data = await response.json();

  if (!response.ok) {
    throw new ApiError(
      response.status === 404 ? 'NOT_FOUND' : 'VALIDATION',
      typeof data.detail === 'string'
        ? data.detail
        : 'Could not cancel booking.',
    );
  }

  return loadSavedBookingDetails(data as BackendBooking);
}
  

export async function markAttendance(id: number, status: 'completed' | 'no_show'): Promise<BookingView> {
  const viewer = requireUser(['trainer', 'receptionist', 'admin']);
  const query = new URLSearchParams({ status });
  if (viewer.role === 'trainer' && viewer.trainer_id) query.set('trainer_id', String(viewer.trainer_id));
  const response = await fetch(`/api/bookings/${id}/attendance?${query.toString()}`, { method: 'POST' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      response.status === 404 ? 'NOT_FOUND' : 'VALIDATION',
      typeof data.detail === 'string' ? data.detail : 'Could not update attendance.',
    );
  }
  return backendBookingToView(data as BackendBooking);
}

/**
 * Which status the admin may pick next, by current status. Paying (pending -> confirmed) and the payment
 * hold running out (pending -> expired) happen on their own. Same table as STATUS_CHANGES in backend/app/admin.py.
 */
export const ADMIN_STATUS_CHANGES: Record<BookingStatus, BookingStatus[]> = {
  pending: ['cancelled'],
  confirmed: ['completed', 'no_show', 'cancelled'],
  completed: ['no_show', 'confirmed'],
  no_show: ['completed', 'confirmed'],
  cancelled: [],
  expired: [],
};

/** Admin override of a booking status. Cancelling a paid booking refunds its payment. */
export async function setBookingStatus(id: number, status: BookingStatus): Promise<BookingView> {
  requireUser(['admin']);
  const booking = await api<BackendBooking>(`/admin/bookings/${id}/status`, 'Could not change the booking status.', {
    method: 'POST',
    body: { status },
  });
  return backendBookingToView(booking);
}

/** Called when the 15-minute payment hold runs out: releases the slot. */
export async function expireBooking(id: number): Promise<void> {
  const response = await fetch(`/api/bookings/${id}/expire`, {
    method: 'POST',
  });

  if (!response.ok) {
    const data = await response.json();

    throw new ApiError(
      'VALIDATION',
      typeof data.detail === 'string'
        ? data.detail
        : 'Could not expire booking.',
    );
  }
}
