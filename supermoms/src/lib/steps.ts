import type { Invitation, InvitationStatus } from './types';

/** The 5 steps of every campaign (Brief, Draft, Approved, Posted, Paid) and how each status shows. */
export const STEP: Record<InvitationStatus, { done: number; fix?: boolean; label: string; tone?: 'gold' | 'coral' | 'leaf' | 'grey' }> = {
  invited: { done: 0, label: 'New invitation', tone: 'gold' },
  accepted: { done: 1, label: 'Send draft' },
  draft_sent: { done: 1, label: 'In review' },
  changes_requested: { done: 1, fix: true, label: 'Fix draft', tone: 'coral' },
  approved: { done: 3, label: 'Ready to post', tone: 'gold' },
  posted: { done: 4, label: 'Bonus counting', tone: 'leaf' },
  bonus_locked: { done: 5, label: 'Complete', tone: 'leaf' },
  declined: { done: 0, label: 'Declined', tone: 'grey' },
  cancelled: { done: 0, label: 'Cancelled', tone: 'grey' },
};

/** Finished campaigns: nothing left for her to do. */
export const DONE_STATUSES: InvitationStatus[] = ['bonus_locked', 'declined', 'cancelled'];

/** Where tapping a campaign takes her. */
export const pageFor = (inv: Invitation) => (inv.status === 'invited' || inv.status === 'declined' ? `/brief/?id=${inv.id}` : `/draft/?id=${inv.id}`);
