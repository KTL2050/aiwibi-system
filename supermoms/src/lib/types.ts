// Shapes of the Super Moms tables (see lumio/supabase/super_moms.sql)

export type InvitationStatus =
  | 'invited' | 'accepted' | 'declined' | 'draft_sent' | 'changes_requested'
  | 'approved' | 'posted' | 'bonus_locked' | 'cancelled';

export interface Campaign {
  id: string;
  name: string;
  product: string | null;
  brief: string | null;
  dos: string[];
  donts: string[];
  image_url: string | null;
  hashtag: string;
  platform: 'instagram' | 'tiktok' | 'both';
  tier: 'short' | 'long';
  fee: number;
  max_bonus: number;
  pts_like: number;
  pts_comment: number;
  pts_save: number;
  pts_share: number;
  point_value: number;
  currency: 'UGX' | 'KES';
  post_deadline: string | null;
  bonus_days: number;
  status: 'draft' | 'live' | 'ended';
}

export interface Invitation {
  id: string;
  campaign_id: string;
  status: InvitationStatus;
  post_url: string | null;
  posted_at: string | null;
  bonus_locks_at: string | null;
  /** Engagement points so far (filled by the 14-day tracker in release 2). */
  points?: number | null;
  campaign: Campaign | null;
}

export interface Payment {
  id: string;
  invitation_id: string;
  kind: 'fee' | 'bonus';
  amount: number;
  currency: 'UGX' | 'KES';
  status: 'due' | 'review' | 'paid' | 'cancelled';
  due_date: string | null;
  paid_at: string | null;
  reference: string | null;
}

export const money = (amount: number, currency: string) =>
  `${currency} ${new Intl.NumberFormat('en-UG').format(amount)}`;

export const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';

export interface Draft {
  id: string;
  invitation_id: string;
  version: number;
  /** A pasted link (Google Drive etc.), or null when she uploaded a video. */
  link: string | null;
  /** Her uploaded video in the private sm-drafts folder; null once it has been deleted after review. */
  video_path?: string | null;
  video_removed_at?: string | null;
  note: string | null;
  submitted_at: string;
  decision: 'approved' | 'changes' | null;
  feedback: string | null;
  change_items: string[];
  reviewed_at: string | null;
}

export const isHttpUrl = (value: string) => {
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

export type MomoNetwork = 'MTN' | 'Airtel' | 'M-Pesa';

export interface Momo {
  momo_network: MomoNetwork | null;
  momo_number: string | null;
  momo_name: string | null;
}

export const networksFor = (country: string | null): MomoNetwork[] =>
  country === 'kenya' ? ['M-Pesa', 'Airtel'] : ['MTN', 'Airtel'];

/** Accepts 07XXXXXXXX / 01XXXXXXXX, or the same with +256 / +254 in front. */
export const isPhoneNumber = (value: string) => /^(0[17]\d{8}|(256|254)[17]\d{8})$/.test(value.replace(/[\s+-]/g, ''));
