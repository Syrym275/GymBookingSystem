import type {
  Booking,
  BookingStatus,
  BookingType,
  Hall,
  Member,
  MembershipPlan,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Trainer,
  UserAccount,
} from '../types';
import type { DB } from './db';
import { DEMO_PASSWORD, TODAY_DATE } from '../config';
import { addDaysStr, dateOf, minutesBetween, pad, parseLocal } from '../utils/format';

export function qrToken(id: number) {
  let h = (id * 2654435761) >>> 0;
  let out = '';
  for (let i = 0; i < 3; i++) {
    h = (Math.imul(h ^ (h >>> 15), 2246822519) + 374761393) >>> 0;
    out += h.toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
  }
  return `GBS-${out}`;
}

function member(
  id: number,
  full_name: string,
  email: string,
  plan: MembershipPlan,
  expires: string,
  created: string,
): Member {
  return {
    member_id: id,
    full_name,
    email,
    phone: `+7701${pad(1234500 + id * 37, 7)}`,
    qr_code_token: qrToken(id),
    membership_plan: plan,
    membership_expires_on: expires,
    created_at: created,
  };
}

export function buildSeed(): DB {
  const trainers: Trainer[] = [
    { trainer_id: 1, full_name: 'Aigerim Sadykova', specialization: 'Strength training', session_price_kzt: 8000, is_active: true },
    { trainer_id: 2, full_name: 'Arman Seitkali', specialization: 'Functional training', session_price_kzt: 6500, is_active: true },
    { trainer_id: 3, full_name: 'Daniyar Ospanov', specialization: 'Boxing', session_price_kzt: 7000, is_active: true },
    { trainer_id: 4, full_name: 'Zhanna Iskakova', specialization: 'Yoga / Pilates', session_price_kzt: 6000, is_active: true },
    { trainer_id: 5, full_name: 'Marat Zhaksylykov', specialization: 'CrossFit', session_price_kzt: 7500, is_active: false },
  ];

  const halls: Hall[] = [
    { hall_id: 1, hall_name: 'Main Hall', capacity: 40, hourly_rate_kzt: 12000, is_active: true },
    { hall_id: 2, hall_name: 'Yoga Studio', capacity: 20, hourly_rate_kzt: 8000, is_active: true },
    { hall_id: 3, hall_name: 'Boxing Studio', capacity: 15, hourly_rate_kzt: 9000, is_active: true },
    { hall_id: 4, hall_name: 'Old Cardio Room', capacity: 25, hourly_rate_kzt: 6000, is_active: false },
  ];

  const members: Member[] = [
    member(1, 'Aruzhan Bekova', 'aruzhan.bekova@example.kz', 'annual', '2027-03-15', '2025-03-15T10:00'),
    member(2, 'Dias Nurlanov', 'dias.nurlanov@example.kz', 'monthly', '2026-11-28', '2026-05-28T12:30'),
    member(3, 'Aliya Tulegenova', 'aliya.tulegenova@example.kz', 'quarterly', '2027-01-10', '2026-04-10T09:15'),
    member(4, 'Yerassyl Omarov', 'yerassyl.omarov@example.kz', 'monthly', '2026-11-20', '2026-06-20T17:40'),
    member(5, 'Kamila Zhumabayeva', 'kamila.zhumabayeva@example.kz', 'annual', '2027-06-30', '2025-06-30T11:05'),
    member(6, 'Timur Abenov', 'timur.abenov@example.kz', 'monthly', '2026-10-31', '2026-09-30T18:20'),
    member(7, 'Saule Kassymova', 'saule.kassymova@example.kz', 'quarterly', '2026-12-20', '2026-09-20T08:45'),
    member(8, 'Madina Rakhimova', 'madina.rakhimova@example.kz', 'monthly', '2026-11-06', '2026-10-06T16:10'),
    member(9, 'Nurzhan Kenesov', 'nurzhan.kenesov@example.kz', 'annual', '2027-02-01', '2026-02-01T13:00'),
    member(10, 'Dana Mukhamedova', 'dana.mukhamedova@example.kz', 'quarterly', '2026-12-05', '2026-09-05T19:25'),
    member(11, 'Beibit Sarsenov', 'beibit.sarsenov@example.kz', 'monthly', '2026-11-30', '2026-10-30T10:50'),
  ];

  // ---- bookings ----------------------------------------------------------
  const bookings: Booking[] = [];
  const createdFor = (start: string) => {
    const d = addDaysStr(dateOf(start), -3);
    return `${d > '2026-11-01' ? '2026-11-01' : d}T10:00`;
  };
  const push = (
    member_id: number,
    booking_type: BookingType,
    trainer_id: number | null,
    hall_id: number | null,
    start_time: string,
    end_time: string,
    status: BookingStatus,
    price_kzt: number,
    createdAt?: string,
  ) => {
    bookings.push({
      booking_id: bookings.length + 1,
      member_id,
      booking_type,
      trainer_id,
      hall_id,
      start_time,
      end_time,
      status,
      price_kzt,
      created_at: createdAt ?? createdFor(start_time),
    });
    return bookings.length;
  };
  // Generated demo bookings were created two days before the session (but never in the future).
  const recentCreated = (date: string) => `${addDaysStr(date, -2) > TODAY_DATE ? TODAY_DATE : addDaysStr(date, -2)}T10:00`;

  // Past training sessions 12-25 Oct: [trainer, date, hour, member, status]
  const past: [number, string, number, number, BookingStatus][] = [
    // Aigerim: 8 sessions, all 18:00 / 19:00, 1 no-show
    [1, '2026-10-12', 18, 1, 'completed'],
    [1, '2026-10-13', 19, 2, 'completed'],
    [1, '2026-10-14', 18, 3, 'completed'],
    [1, '2026-10-15', 19, 1, 'completed'],
    [1, '2026-10-19', 18, 4, 'no_show'],
    [1, '2026-10-20', 19, 2, 'completed'],
    [1, '2026-10-22', 18, 5, 'completed'],
    [1, '2026-10-24', 18, 7, 'completed'],
    // Arman: 3 (2 evening, 1 before 17:00)
    [2, '2026-10-13', 18, 3, 'completed'],
    [2, '2026-10-16', 19, 5, 'completed'],
    [2, '2026-10-21', 10, 8, 'completed'],
    // Daniyar: 3 (1 evening, 2 before 17:00)
    [3, '2026-10-14', 18, 6, 'completed'],
    [3, '2026-10-17', 11, 9, 'completed'],
    [3, '2026-10-23', 9, 10, 'no_show'],
    // Zhanna: 3 (all before 17:00)
    [4, '2026-10-12', 8, 7, 'completed'],
    [4, '2026-10-15', 12, 8, 'completed'],
    [4, '2026-10-22', 15, 11, 'completed'],
  ];
  for (const [t, date, hour, m, status] of past) {
    const price = trainers.find((x) => x.trainer_id === t)!.session_price_kzt;
    push(m, 'training', t, null, `${date}T${pad(hour)}:00`, `${date}T${pad(hour + 1)}:00`, status, price);
  }
  // Past hall rentals
  push(2, 'hall_rental', null, 1, '2026-10-16T18:00', '2026-10-16T20:00', 'completed', 24000);
  push(3, 'hall_rental', null, 2, '2026-10-18T10:00', '2026-10-18T12:00', 'completed', 16000);
  push(4, 'hall_rental', null, 3, '2026-10-24T17:00', '2026-10-24T19:00', 'completed', 18000);

  // Week 2-8 Nov (booking ids 21-31)
  push(1, 'training', 1, null, '2026-11-02T18:00', '2026-11-02T19:00', 'confirmed', 8000); // 21
  push(2, 'training', 1, null, '2026-11-02T19:00', '2026-11-02T20:00', 'confirmed', 8000); // 22
  push(3, 'training', 4, null, '2026-11-03T08:00', '2026-11-03T09:00', 'confirmed', 6000); // 23
  push(5, 'hall_rental', null, 1, '2026-11-04T18:00', '2026-11-04T20:00', 'confirmed', 24000); // 24
  push(7, 'hall_rental', null, 1, '2026-11-04T20:00', '2026-11-04T22:00', 'confirmed', 24000); // 25
  push(4, 'training', 1, null, '2026-11-04T18:00', '2026-11-04T19:00', 'pending', 8000); // 26
  push(4, 'hall_rental', null, 2, '2026-11-06T17:00', '2026-11-06T19:00', 'pending', 16000); // 27
  push(3, 'hall_rental', null, 2, '2026-11-05T12:00', '2026-11-05T13:00', 'cancelled', 8000); // 28
  push(5, 'training', 2, null, '2026-11-05T19:00', '2026-11-05T20:00', 'confirmed', 6500); // 29
  push(1, 'training', 3, null, '2026-11-03T17:00', '2026-11-03T18:00', 'expired', 7000); // 30
  push(2, 'hall_rental', null, 3, '2026-11-07T10:00', '2026-11-07T12:00', 'confirmed', 18000); // 31

  // Demo history for the trainer area (booking ids 32+): about eight weeks back and ten days ahead of
  // "today" for trainer 1 (Aigerim), so the dashboards and charts always have recent data to show.
  // Slots that collide with the fixed rows above are skipped. Yerassyl (4) keeps exactly 2 unpaid bookings.
  {
    const price = trainers[0].session_price_kzt;
    const clientPool = [1, 2, 3, 1, 4, 2, 5, 1, 7, 3, 9, 2, 10, 1, 8, 4, 5, 2];
    const mayBePending = [2, 3, 5, 7, 9, 10];
    const slotTaken = new Set(bookings.filter((b) => b.trainer_id === 1).map((b) => b.start_time));
    const memberTaken = new Set(bookings.map((b) => `${b.member_id}|${b.start_time}`));
    const pendingMembers = new Set<number>();
    let n = 0;
    for (let off = -56; off <= 10; off++) {
      const date = addDaysStr(TODAY_DATE, off);
      const dow = parseLocal(date).getDay(); // 0 = Sunday
      if (dow === 0) continue;
      const hours = dow === 6 ? [11] : off % 3 === 0 ? [9, 18] : [18, 19];
      for (const hour of hours) {
        const start = `${date}T${pad(hour)}:00`;
        // Beibit (11) joined recently: two sessions last week make him a "New" client.
        const member = (off === -4 && hour === 18) || (off === -2 && hour === 19) ? 11 : clientPool[n % clientPool.length];
        n += 1;
        if (slotTaken.has(start) || memberTaken.has(`${member}|${start}`)) continue;
        let status: BookingStatus;
        if (off < 0) status = n % 9 === 0 ? 'no_show' : n % 13 === 0 ? 'cancelled' : 'completed';
        else if (off >= 3 && n % 4 === 0 && mayBePending.includes(member) && !pendingMembers.has(member)) {
          status = 'pending';
          pendingMembers.add(member);
        } else status = 'confirmed';
        push(member, 'training', 1, null, start, `${date}T${pad(hour + 1)}:00`, status, price, recentCreated(date));
        slotTaken.add(start);
        memberTaken.add(`${member}|${start}`);
      }
    }
  }

  // Demo history for the admin area: the other trainers and the halls get the same treatment (eight weeks
  // back, ten days ahead of "today"), so revenue, reports and the payments log always show recent activity.
  // Cancelled bookings that were paid get a refunded payment. Collisions with existing rows are skipped.
  const refunded = new Set<number>();
  {
    const memberPool = [2, 3, 5, 7, 9, 10, 1, 4, 8, 2, 5, 3];
    const mayBePending = [2, 3, 5, 7, 9, 10];
    const slotTaken = new Set(bookings.map((b) => `${b.trainer_id !== null ? `t${b.trainer_id}` : `h${b.hall_id}`}|${b.start_time}`));
    const memberTaken = new Set(bookings.map((b) => `${b.member_id}|${b.start_time}`));
    const pendingMembers = new Set<number>();
    let n = 7;

    const statusFor = (off: number, member: number): BookingStatus => {
      if (off < 0) return n % 9 === 0 ? 'no_show' : n % 11 === 0 ? 'cancelled' : 'completed';
      if (off >= 3 && n % 4 === 0 && mayBePending.includes(member) && !pendingMembers.has(member)) {
        pendingMembers.add(member);
        return 'pending';
      }
      return 'confirmed';
    };

    // [trainer id, weekday start hours, saturday start hours]
    const trainerPlans: [number, number[], number[]][] = [
      [2, [17, 19], [10]],
      [3, [11, 18], [12]],
      [4, [8, 12], [9]],
    ];
    for (const [tid, weekdayHours, saturdayHours] of trainerPlans) {
      const price = trainers.find((t) => t.trainer_id === tid)!.session_price_kzt;
      for (let off = -56; off <= 10; off++) {
        const date = addDaysStr(TODAY_DATE, off);
        const dow = parseLocal(date).getDay();
        if (dow === 0 || (off + tid) % 2 !== 0) continue; // no Sundays, every other day
        for (const hour of dow === 6 ? saturdayHours : weekdayHours) {
          const start = `${date}T${pad(hour)}:00`;
          const member = memberPool[n % memberPool.length];
          n += 1;
          if (slotTaken.has(`t${tid}|${start}`) || memberTaken.has(`${member}|${start}`)) continue;
          const status = statusFor(off, member);
          const id = push(member, 'training', tid, null, start, `${date}T${pad(hour + 1)}:00`, status, price, recentCreated(date));
          if (status === 'cancelled' && n % 2 === 0) refunded.add(id);
          slotTaken.add(`t${tid}|${start}`);
          memberTaken.add(`${member}|${start}`);
        }
      }
    }

    // Hall rentals: two-hour blocks, a few per week for each active hall.
    for (const hall of halls.filter((h) => h.is_active)) {
      for (let off = -56; off <= 10; off++) {
        const date = addDaysStr(TODAY_DATE, off);
        const dow = parseLocal(date).getDay();
        if (dow === 0 || (off + hall.hall_id * 2) % 3 !== 0) continue; // about every third day
        const hour = dow === 6 ? 10 : 18;
        const start = `${date}T${pad(hour)}:00`;
        const member = memberPool[n % memberPool.length];
        n += 1;
        if (slotTaken.has(`h${hall.hall_id}|${start}`) || memberTaken.has(`${member}|${start}`)) continue;
        const status = statusFor(off, member);
        const id = push(member, 'hall_rental', null, hall.hall_id, start, `${date}T${pad(hour + 2)}:00`, status, hall.hourly_rate_kzt * 2, recentCreated(date));
        if (status === 'cancelled' && n % 2 === 0) refunded.add(id);
        slotTaken.add(`h${hall.hall_id}|${start}`);
        memberTaken.add(`${member}|${start}`);
      }
    }
  }

  // ---- payments ----------------------------------------------------------
  const payments: Payment[] = [];
  const methods: PaymentMethod[] = ['card', 'nfc', 'app', 'card', 'cash'];
  const addPayment = (b: Booking, status: PaymentStatus, method: PaymentMethod) => {
    const id = payments.length + 1;
    const date = dateOf(b.created_at);
    payments.push({
      payment_id: id,
      booking_id: b.booking_id,
      amount_kzt: b.price_kzt,
      method,
      payment_status: status,
      provider_txn_ref: `TXN-${date.replace(/-/g, '')}-${pad(id, 4)}`,
      created_at: `${date}T10:${pad(10 + (id % 40))}`,
    });
  };
  for (const b of bookings) {
    if (b.status === 'confirmed' || b.status === 'completed' || b.status === 'no_show') {
      // booking 24: payment 24 declined, then 25 approved; some generated bookings need a second try as well
      if (b.booking_id === 24 || (b.booking_id > 31 && b.booking_id % 6 === 0)) addPayment(b, 'declined', 'card');
      addPayment(b, 'approved', b.booking_id === 24 ? 'app' : methods[b.booking_id % methods.length]);
    } else if (refunded.has(b.booking_id)) {
      addPayment(b, 'refunded', methods[b.booking_id % methods.length]); // paid, then cancelled
    }
  }

  // ---- login accounts ----------------------------------------------------
  const users: UserAccount[] = [
    { user_id: 1, full_name: 'Madi Akhmetov', email: 'manager@gym.kz', password: DEMO_PASSWORD, role: 'admin', is_active: true },
    { user_id: 2, full_name: 'Anel Rakhimova', email: 'reception@gym.kz', password: DEMO_PASSWORD, role: 'receptionist', is_active: true },
    ...trainers
      .filter((t) => t.is_active)
      .map<UserAccount>((t, i) => ({
        user_id: 3 + i,
        full_name: t.full_name,
        email: `${t.full_name.toLowerCase().replace(' ', '.')}@gym.kz`,
        password: DEMO_PASSWORD,
        role: 'trainer',
        trainer_id: t.trainer_id,
        is_active: true,
      })),
    ...members.map<UserAccount>((m) => ({
      user_id: 10 + m.member_id,
      full_name: m.full_name,
      email: m.email,
      password: DEMO_PASSWORD,
      role: 'member',
      member_id: m.member_id,
      is_active: true,
    })),
  ];

  // sanity: every booking has a sensible duration
  bookings.forEach((b) => {
    if (minutesBetween(b.start_time, b.end_time) <= 0) throw new Error('bad seed booking');
  });

  return {
    members,
    trainers,
    halls,
    bookings,
    payments,
    users,
    // Sign-ups waiting for an admin: shown in Admin > Trainers > Trainer applications.
    applications: [
      { application_id: 1, full_name: 'Dana Zhumagul', email: 'dana.zhumagul@example.kz', specialization: 'Pilates', session_price_kzt: 6500, created_at: `${addDaysStr(TODAY_DATE, -1)}T14:20`, review_status: 'checking', review_reasons: [] },
      { application_id: 2, full_name: 'Ruslan Abenov', email: 'ruslan.abenov@example.kz', specialization: 'Kickboxing', session_price_kzt: 7500, created_at: `${addDaysStr(TODAY_DATE, -3)}T09:05`, review_status: 'checking', review_reasons: [] },
    ],
    seq: {
      booking: bookings.length,
      payment: payments.length,
      member: members.length,
      trainer: trainers.length,
      hall: halls.length,
      user: Math.max(...users.map((u) => u.user_id)),
      application: 2,
    },
  };
}
