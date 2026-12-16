// Sample data for looking at screens on localhost (npm run dev, then add ?demo=1 or ?demo=empty).
// Never used in the live build: useSuperMom only reads this when NODE_ENV is 'development'.
import type { SuperMomData } from './useSuperMom';
import type { Draft } from './types';

const base = {
  product: 'Aiwibi water wipes',
  brief: 'Show a quick, gentle wipe-time moment with your baby. Film at home in natural light and talk in your own words: why you trust these wipes for your little one.',
  dos: ['Show the pack clearly in the first 3 seconds', 'Film in natural light', 'Say the hashtag out loud'],
  donts: ['No other wipe brands in the video', 'No music with copyright'],
  image_url: '/sm/demo/c-wipetime.jpg', platform: 'instagram' as const,
  max_bonus: 125000, pts_like: 1, pts_comment: 3, pts_save: 4, pts_share: 5, point_value: 50,
  currency: 'UGX' as const, bonus_days: 14, status: 'live' as const,
};

export const DEMO: SuperMomData = {
  userId: 'demo',
  demo: true,
  fullName: 'Grace Namugga',
  photoUrl: '/sm/demo/avatar.jpg',
  country: 'uganda',
  invitations: [
    { id: 'i1', campaign_id: 'c1', status: 'approved', post_url: null, posted_at: null, bonus_locks_at: null,
      campaign: { ...base, id: 'c1', name: 'Wipe-time routine', hashtag: '#AiwibiSuperMom', tier: 'short', fee: 25000, post_deadline: '2026-12-14' } },
    { id: 'i2', campaign_id: 'c2', status: 'posted', post_url: 'https://instagram.com/reel/x', posted_at: '2026-12-04T16:40:00Z', bonus_locks_at: '2026-12-18T16:40:00Z', points: 1728,
      campaign: { ...base, id: 'c2', name: 'Sun-safe day out', product: 'Aiwibi baby sunscreen', image_url: '/sm/demo/c-sunsafe.jpg', hashtag: '#AiwibiSuperMom', tier: 'short', fee: 25000, post_deadline: '2026-12-05' } },
    { id: 'i3', campaign_id: 'c3', status: 'invited', post_url: null, posted_at: null, bonus_locks_at: null,
      campaign: { ...base, id: 'c3', name: 'Papaya fresh', product: 'Aiwibi papaya wipes', image_url: '/sm/demo/c-papaya.jpg', hashtag: '#AiwibiPapaya', tier: 'long', fee: 40000, max_bonus: 110000, post_deadline: '2026-12-20' } },
    { id: 'i4', campaign_id: 'c4', status: 'changes_requested', post_url: null, posted_at: null, bonus_locks_at: null,
      campaign: { ...base, id: 'c4', name: 'Bath-time calm', image_url: '/sm/demo/c-bathtime.jpg', hashtag: '#AiwibiSuperMom', tier: 'short', fee: 25000, post_deadline: '2026-12-16' } },
    { id: 'i5', campaign_id: 'c5', status: 'accepted', post_url: null, posted_at: null, bonus_locks_at: null,
      campaign: { ...base, id: 'c5', name: 'Nappy change in 20 seconds', image_url: '/sm/demo/c-nappy.jpg', hashtag: '#AiwibiSuperMom', tier: 'short', fee: 25000, post_deadline: '2026-12-22' } },
    { id: 'i0', campaign_id: 'c0', status: 'bonus_locked', post_url: 'https://instagram.com/reel/y', posted_at: '2026-11-10T09:00:00Z', bonus_locks_at: '2026-11-24T09:00:00Z', points: 2300,
      campaign: { ...base, id: 'c0', name: 'First steps, fresh skin', image_url: '/sm/demo/c-bathtime.jpg', hashtag: '#AiwibiSuperMom', tier: 'short', fee: 25000, post_deadline: '2026-11-12', status: 'ended' as const } },
    { id: 'i6', campaign_id: 'c6', status: 'declined', post_url: null, posted_at: null, bonus_locks_at: null,
      campaign: { ...base, id: 'c6', name: 'Travel-size wipes', image_url: '/sm/demo/c-sunsafe.jpg', hashtag: '#AiwibiOnTheGo', tier: 'long', fee: 40000, max_bonus: 110000, post_deadline: '2026-11-30' } },
    { id: 'i7', campaign_id: 'c7', status: 'bonus_locked', post_url: 'https://instagram.com/reel/z', posted_at: '2026-10-20T09:00:00Z', bonus_locks_at: '2026-11-03T09:00:00Z', points: 1840,
      campaign: { ...base, id: 'c7', name: 'Morning routine', image_url: '/sm/demo/c-wipetime.jpg', hashtag: '#AiwibiSuperMom', tier: 'short', fee: 25000, post_deadline: '2026-10-22', status: 'ended' as const } },
    { id: 'i8', campaign_id: 'c8', status: 'bonus_locked', post_url: 'https://instagram.com/reel/w', posted_at: '2026-10-02T09:00:00Z', bonus_locks_at: '2026-10-16T09:00:00Z', points: 2200,
      campaign: { ...base, id: 'c8', name: 'Papaya picnic', product: 'Aiwibi papaya wipes', image_url: '/sm/demo/c-papaya.jpg', hashtag: '#AiwibiPapaya', tier: 'long', fee: 40000, max_bonus: 110000, post_deadline: '2026-10-05', status: 'ended' as const } },
  ],
  payments: [
    { id: 'p1', invitation_id: 'i2', kind: 'fee', amount: 25000, currency: 'UGX', status: 'due', due_date: '2026-12-11', paid_at: null, reference: null },
    { id: 'p2', invitation_id: 'i0', kind: 'bonus', amount: 115000, currency: 'UGX', status: 'paid', due_date: null, paid_at: new Date().toISOString(), reference: 'MM-48213' },
    { id: 'p3', invitation_id: 'i0', kind: 'fee', amount: 25000, currency: 'UGX', status: 'paid', due_date: null, paid_at: new Date().toISOString(), reference: 'MM-47790' },
    { id: 'p4', invitation_id: 'i7', kind: 'bonus', amount: 92000, currency: 'UGX', status: 'paid', due_date: null, paid_at: '2026-11-05T11:20:00Z', reference: 'MM-46102' },
    { id: 'p5', invitation_id: 'i7', kind: 'fee', amount: 25000, currency: 'UGX', status: 'paid', due_date: null, paid_at: '2026-10-22T15:05:00Z', reference: 'MM-45530' },
    { id: 'p6', invitation_id: 'i8', kind: 'bonus', amount: 110000, currency: 'UGX', status: 'paid', due_date: null, paid_at: '2026-10-18T09:40:00Z', reference: 'MM-44871' },
    { id: 'p7', invitation_id: 'i8', kind: 'fee', amount: 40000, currency: 'UGX', status: 'paid', due_date: null, paid_at: '2026-10-06T10:15:00Z', reference: 'MM-44102' },
  ],
};

export const DEMO_EMPTY: SuperMomData = { ...DEMO, invitations: [], payments: [] };

export const DEMO_DRAFTS: Draft[] = [
  { id: 'd1', invitation_id: 'i1', version: 1, link: 'https://drive.google.com/file/d/demo1/view', note: null, submitted_at: '2026-12-08T10:12:00Z',
    decision: 'approved', feedback: 'Lovely and natural. Go ahead and post.', change_items: [], reviewed_at: '2026-12-08T15:30:00Z' },
  { id: 'd2', invitation_id: 'i4', version: 1, link: 'https://drive.google.com/file/d/demo2/view', note: 'Filmed in the evening', submitted_at: '2026-12-09T18:02:00Z',
    decision: 'changes', feedback: 'Nice energy! Two small fixes and it is ready.',
    change_items: ['Show the wipes pack in the first 3 seconds', 'Say #AiwibiSuperMom out loud at the end'], reviewed_at: '2026-12-10T09:20:00Z' },
];

export const DEMO_MOMO = { momo_network: 'MTN' as const, momo_number: '0772123456', momo_name: 'Grace Namugga' };

export const DEMO_SOCIAL = [
  { platform: 'instagram', auth_status: 'active' },
  { platform: 'tiktok', auth_status: 'reconnect_required' },
];

export const DEMO_MEMBER = { upgraded_at: '2026-11-14T10:00:00Z' };

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
export const DEMO_NOTICES = [
  { id: 'n1', kind: 'sm_changes', title: 'Two small fixes on Bath-time calm', body: 'Show the wipes pack in the first 3 seconds, and say the hashtag at the end.', link: 'sm-draft.html?id=i4', read_at: null, created_at: hoursAgo(2) },
  { id: 'n2', kind: 'sm_invited', title: 'New paid campaign: Papaya fresh', body: 'Aiwibi papaya wipes. UGX 40,000 fee + bonus up to UGX 110,000.', link: 'sm-brief.html?id=i3', read_at: null, created_at: hoursAgo(20) },
  { id: 'n3', kind: 'sm_approved', title: 'Wipe-time routine is approved', body: 'Lovely and natural. Go ahead and post.', link: 'sm-draft.html?id=i1', read_at: hoursAgo(30), created_at: hoursAgo(50) },
  { id: 'n4', kind: 'sm_paid', title: 'You’ve been paid UGX 115,000', body: 'Bonus for First steps, fresh skin. Reference MM-48213.', link: 'sm-earnings.html', read_at: hoursAgo(70), created_at: hoursAgo(96) },
  { id: 'n5', kind: 'sm_posted', title: 'We found your Sun-safe day out post', body: 'Your fee of UGX 25,000 is on its way. Bonus points count until 18 Dec.', link: 'sm-draft.html?id=i2', read_at: hoursAgo(200), created_at: hoursAgo(230) },
  { id: 'n6', kind: 'sm_invited', title: 'New paid campaign: Nappy change in 20 seconds', body: 'Aiwibi water wipes. UGX 25,000 fee + bonus up to UGX 125,000.', link: 'sm-brief.html?id=i5', read_at: hoursAgo(260), created_at: hoursAgo(300) },
  { id: 'n7', kind: 'sm_welcome', title: 'Welcome to Super Moms, Grace!', body: 'You can now get paid campaigns from Aiwibi. Add your mobile money number so we can pay you.', link: 'sm-earnings.html', read_at: hoursAgo(700), created_at: hoursAgo(720) },
];
