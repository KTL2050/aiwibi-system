// Sample data for the Campaigns page. Loaded only in sample mode (see src/lib/sample.ts).
import type { InvitationStatus } from '@/lib/types';

/* ---------- sample data (localhost ?demo=1 only) ---------- */
const ago = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();
const ahead = (d: number) => ago(-d).slice(0, 10);
const inv = (id: string, name: string, status: InvitationStatus) => ({ id, status, user_id: id, creator: { full_name: name } });
const base = { hashtag: '#AiwibiSuperMom', currency: 'UGX' as const, country: 'uganda' };
export const DEMO_ROWS = [
  { ...base, id: 'c3', name: 'Papaya fresh', product: 'Aiwibi papaya wipes', image_url: '/sm/demo/c-papaya.jpg', hashtag: '#AiwibiPapaya', tier: 'long', fee: 40000, max_bonus: 110000, post_deadline: ahead(9), status: 'live', created_at: ago(1),
    invitations: [inv('a1', 'Grace Namugga', 'invited'), inv('a2', 'Faith Nalwoga', 'draft_sent'), inv('a3', 'Esther Nakato', 'accepted'), inv('a4', 'Brenda Atim', 'invited'), inv('a5', 'Shamim Nakawooya', 'declined'), { ...inv('t1', 'Test Account', 'accepted'), is_test: true }] },
  { ...base, id: 'c1', name: 'Wipe-time routine', product: 'Aiwibi water wipes', image_url: '/sm/demo/c-wipetime.jpg', tier: 'short', fee: 25000, max_bonus: 125000, post_deadline: ahead(2), status: 'live', created_at: ago(8),
    invitations: [inv('b1', 'Grace Namugga', 'approved'), inv('b2', 'Brenda Atim', 'draft_sent'), inv('b3', 'Doreen Namutebi', 'posted'), inv('b4', 'Patience Akello', 'posted'), inv('b5', 'Esther Nakato', 'changes_requested'), inv('b6', 'Faith Nalwoga', 'posted')] },
  { ...base, id: 'c2', name: 'Sun-safe day out', product: 'Aiwibi baby sunscreen', image_url: '/sm/demo/c-sunsafe.jpg', tier: 'short', fee: 25000, max_bonus: 125000, post_deadline: ahead(-1), status: 'live', created_at: ago(14),
    invitations: [inv('d1', 'Grace Namugga', 'posted'), inv('d2', 'Shamim Nakawooya', 'posted'), inv('d3', 'Doreen Namutebi', 'posted'), inv('d4', 'Brenda Atim', 'declined')] },
  { ...base, id: 'c4', name: 'Bath-time calm', product: 'Aiwibi water wipes', image_url: '/sm/demo/c-bathtime.jpg', tier: 'short', fee: 25000, max_bonus: 125000, post_deadline: ahead(5), status: 'live', created_at: ago(6),
    invitations: [inv('e1', 'Grace Namugga', 'changes_requested'), inv('e2', 'Esther Nakato', 'draft_sent'), inv('e3', 'Doreen Namutebi', 'draft_sent'), inv('e4', 'Patience Akello', 'approved')] },
  { ...base, id: 'c5', name: 'Nappy change in 20 seconds', product: 'Aiwibi water wipes', image_url: '/sm/demo/c-nappy.jpg', tier: 'short', fee: 25000, max_bonus: 125000, post_deadline: ahead(11), status: 'live', created_at: ago(12),
    invitations: [inv('f1', 'Grace Namugga', 'accepted'), inv('f2', 'Patience Akello', 'draft_sent'), inv('f3', 'Faith Nalwoga', 'accepted')] },
  // Kenya: KES amounts are placeholders until the real Kenya fees are decided.
  { ...base, id: 'k1', name: 'Sun-safe day out', product: 'Aiwibi baby sunscreen', image_url: '/sm/demo/c-sunsafe.jpg', tier: 'short', fee: 2500, max_bonus: 12500, currency: 'KES', country: 'kenya', post_deadline: ahead(6), status: 'live', created_at: ago(5),
    invitations: [inv('m1k', 'Lilian Kemunto', 'draft_sent'), inv('m2k', 'Purity Njeri', 'draft_sent')] },
  { ...base, id: 'c9', name: 'Christmas gift bundle', product: 'Aiwibi gift set', image_url: '/sm/demo/c-papaya.jpg', tier: 'long', fee: 40000, max_bonus: 110000, post_deadline: ahead(10), status: 'draft', created_at: ago(0.2),
    invitations: [inv('g1', 'Grace Namugga', 'invited'), inv('g2', 'Faith Nalwoga', 'invited'), inv('g3', 'Doreen Namutebi', 'invited')] },
  { ...base, id: 'c10', name: 'New year, fresh start', product: 'Aiwibi water wipes', image_url: null, tier: 'short', fee: 25000, max_bonus: 125000, post_deadline: null, status: 'draft', created_at: ago(2),
    invitations: [] },
  { ...base, id: 'c0', name: 'First steps, fresh skin', product: 'Aiwibi water wipes', image_url: '/sm/demo/c-bathtime.jpg', tier: 'short', fee: 25000, max_bonus: 125000, post_deadline: ahead(-35), status: 'ended', created_at: ago(50),
    invitations: [inv('h1', 'Grace Namugga', 'bonus_locked'), inv('h2', 'Esther Nakato', 'bonus_locked'), inv('h3', 'Faith Nalwoga', 'bonus_locked'), inv('h4', 'Brenda Atim', 'declined')] },
  { ...base, id: 'c7', name: 'Morning routine', product: 'Aiwibi water wipes', image_url: '/sm/demo/c-wipetime.jpg', tier: 'short', fee: 25000, max_bonus: 125000, post_deadline: ahead(-53), status: 'ended', created_at: ago(65),
    invitations: [inv('k1', 'Grace Namugga', 'bonus_locked'), inv('k2', 'Patience Akello', 'bonus_locked')] },
];
