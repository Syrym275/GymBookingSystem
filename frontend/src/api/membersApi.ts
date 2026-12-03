import type { MemberView, MembershipPlan } from '../types';
import { getDb } from '../mock/db';
import { ApiError } from './ApiError';
import { api } from './http';
import { clone, delay } from './helpers';
import { requireUser } from './session';
import { memberViewFor } from './views';

/** The signed-in member's own record (includes email + QR token). */
export async function getMyProfile(): Promise<MemberView> {
  const viewer = requireUser(['member']);

  if (!viewer.member_id) {
    throw new ApiError('NOT_FOUND', 'Member not found.');
  }

  const response = await fetch(`/api/members/${viewer.member_id}`);
  const data = await response.json();

  if (!response.ok) {
    throw new ApiError(
      response.status === 404 ? 'NOT_FOUND' : 'VALIDATION',
      typeof data.detail === 'string'
        ? data.detail
        : 'Could not load member profile.',
    );
  }

  return data as MemberView;
}

/** Reception: name / phone / plan only. Admin: everything. Members and trainers: no access. */
export async function listMembers(q = ''): Promise<MemberView[]> {
  requireUser(['receptionist', 'admin']);
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  let response: Response;
  try {
    const query = params.toString();
    response = await fetch(`/api/members${query ? `?${query}` : ''}`);
  } catch {
    throw new ApiError('VALIDATION', 'Could not load members. Check the backend connection and try again.');
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiError('VALIDATION', 'The member service returned an invalid response.');
  }
  if (!response.ok || !Array.isArray(data)) {
    const detail = typeof data === 'object' && data !== null && 'detail' in data && typeof data.detail === 'string'
      ? data.detail
      : 'Could not load members.';
    throw new ApiError('VALIDATION', detail);
  }
  return data as MemberView[];
}

export async function getMember(id: number): Promise<MemberView> {
  await delay();
  const viewer = requireUser(['receptionist', 'admin']);
  const m = getDb().members.find((x) => x.member_id === id);
  if (!m) throw new ApiError('NOT_FOUND', 'Member not found.');
  return clone(memberViewFor(m, viewer));
}

export async function updateMemberPlan(id: number, plan: MembershipPlan): Promise<MemberView> {
  requireUser(['admin']);
  return api<MemberView>(`/admin/members/${id}`, 'Could not change the plan.', { method: 'PATCH', body: { membership_plan: plan } });
}

/** Extend from the later of (current expiry, today) by N months. */
export async function extendMembership(id: number, months: number): Promise<MemberView> {
  requireUser(['admin']);
  return api<MemberView>(`/admin/members/${id}/extend`, 'Could not extend the membership.', { method: 'POST', body: { months } });
}

// ---- membership freeze (backend: app/freezes.py) ----

export type FreezeState = 'scheduled' | 'active' | 'finished' | 'cancelled';

export interface MembershipFreeze {
  freeze_id: number;
  starts_on: string; // first frozen day, YYYY-MM-DD
  ends_on: string; // last frozen day
  days: number;
  state: FreezeState;
  created_at: string;
}

export interface FreezeOverview {
  membership_plan: MembershipPlan;
  membership_expires_on: string;
  allowed: number; // freezes per paid period: monthly 1, quarterly 2, annual 3
  used: number;
  remaining: number;
  current: MembershipFreeze | null; // scheduled or running now
  history: MembershipFreeze[]; // newest first
  min_days: number;
  max_days: number;
  max_start_ahead_days: number;
  today: string; // the server's date
}

export async function getFreezes(memberId: number): Promise<FreezeOverview> {
  return api<FreezeOverview>(`/members/${memberId}/freezes`, 'Could not load the membership freeze.');
}

export async function freezeMembership(memberId: number, startsOn: string, days: number): Promise<FreezeOverview> {
  return api<FreezeOverview>(`/members/${memberId}/freezes`, 'Could not freeze the membership.', {
    method: 'POST',
    body: { starts_on: startsOn, days },
  });
}

/** Ends a running freeze today (unused days come back) or cancels one that has not started (all days back). */
export async function endFreeze(memberId: number, freezeId: number): Promise<FreezeOverview> {
  return api<FreezeOverview>(`/members/${memberId}/freezes/${freezeId}/end`, 'Could not end the freeze.', {
    method: 'POST',
  });
}
