// Sample data for the Reports page. Loaded only in sample mode (see src/lib/sample.ts).
import type { Raw, RInvite } from '@/app/admin/reports/page';

const DAY = 86400_000;

/* ---------- sample data (localhost ?demo=1 only): steady numbers built from a fixed seed ---------- */
function seeded(key: string) {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return (n = 1) => { h = (Math.imul(h, 1103515245) + 12345) >>> 0; return ((h >>> 8) % 10000) / 10000 * n; };
}
const UG = ['Grace Namugga', 'Esther Nakato', 'Brenda Atim', 'Faith Nalwoga', 'Patience Akello', 'Doreen Namutebi', 'Shamim Nakawooya'];
const KE = ['Lilian Kemunto', 'Purity Njeri'];
export const DEMO_CAMPAIGNS = [
  { id: 'c8', name: 'Papaya picnic', country: 'uganda', currency: 'UGX', fee: 40000, bonus: 110000, start: 100, moms: UG.slice(0, 5) },
  { id: 'c7', name: 'Morning routine', country: 'uganda', currency: 'UGX', fee: 25000, bonus: 125000, start: 80, moms: [...UG.slice(0, 4), UG[6]] },
  { id: 'c0', name: 'First steps, fresh skin', country: 'uganda', currency: 'UGX', fee: 25000, bonus: 125000, start: 55, moms: UG.slice(0, 6) },
  { id: 'k1', name: 'Sun-safe day out (Kenya)', country: 'kenya', currency: 'KES', fee: 2500, bonus: 12500, start: 30, moms: KE },
  { id: 'c2', name: 'Sun-safe day out', country: 'uganda', currency: 'UGX', fee: 25000, bonus: 125000, start: 26, moms: [UG[0], UG[2], UG[5], UG[6]] },
  { id: 'c5', name: 'Nappy change in 20 seconds', country: 'uganda', currency: 'UGX', fee: 25000, bonus: 125000, start: 13, moms: [UG[0], UG[3], UG[4]] },
  { id: 'c1', name: 'Wipe-time routine', country: 'uganda', currency: 'UGX', fee: 25000, bonus: 125000, start: 11, moms: UG.slice(0, 6) },
  { id: 'c4', name: 'Bath-time calm', country: 'uganda', currency: 'UGX', fee: 25000, bonus: 125000, start: 8, moms: [UG[0], UG[1], UG[4], UG[5]] },
  { id: 'c3', name: 'Papaya fresh', country: 'uganda', currency: 'UGX', fee: 40000, bonus: 110000, start: 2, moms: UG.slice(0, 5) },
];
export function demoRaw(): Raw {
  const now = Date.now();
  const at = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();
  const raw: Raw = { members: 9, campaigns: [], invites: [], drafts: [], payments: [], stats: {} };
  for (const c of DEMO_CAMPAIGNS) {
    raw.campaigns.push({ id: c.id, name: c.name, country: c.country, currency: c.currency, post_deadline: at(c.start - 12).slice(0, 10) });
    c.moms.forEach((name, i) => {
      const r = seeded(c.id + name);
      const id = `${c.id}-${i}`;
      const user_id = name;
      const inv: RInvite = { id, campaign_id: c.id, user_id, status: 'invited', invited_at: at(c.start), responded_at: null, posted_at: null, post_id: null, post_url: null, creator: { full_name: name } };
      raw.invites.push(inv);
      const answer = c.start - 0.5 - r(1);
      if (answer < 0) return;
      inv.responded_at = at(answer);
      if (r() < 0.12) { inv.status = 'declined'; return; }
      inv.status = 'accepted';
      const sent1 = answer - 2.5 - r(2);
      if (sent1 < 0) return;
      inv.status = 'draft_sent';
      const firstTime = r() < 0.62;
      const rev1 = sent1 - 0.3 - r(1.2);
      raw.drafts.push({ invitation_id: id, version: 1, submitted_at: at(sent1), reviewed_at: rev1 >= 0 ? at(rev1) : null, decision: rev1 >= 0 ? (firstTime ? 'approved' : 'changes') : null });
      if (rev1 < 0) return;
      let approved = rev1;
      if (!firstTime) {
        inv.status = 'changes_requested';
        const sent2 = rev1 - 1.2 - r(1);
        if (sent2 < 0) return;
        inv.status = 'draft_sent';
        const rev2 = sent2 - 0.4 - r(0.8);
        raw.drafts.push({ invitation_id: id, version: 2, submitted_at: at(sent2), reviewed_at: rev2 >= 0 ? at(rev2) : null, decision: rev2 >= 0 ? 'approved' : null });
        if (rev2 < 0) return;
        approved = rev2;
      }
      inv.status = 'approved';
      const posted = approved - 0.5 - r(2.5);
      if (posted < 0) return;
      inv.status = 'posted';
      inv.posted_at = at(posted);
      inv.post_id = `post-${id}`;
      const views = Math.round(2500 + r(26000) * (c.country === 'kenya' ? 0.7 : 1));
      raw.stats[inv.post_id] = { views, likes: Math.round(views * (0.06 + r(0.07))), comments: Math.round(views * (0.004 + r(0.006))), shares: Math.round(views * (0.002 + r(0.005))) };
      const feePaid = posted - 1.5;
      raw.payments.push({ invitation_id: id, user_id, kind: 'fee', amount: c.fee, currency: c.currency, status: feePaid >= 0 ? 'paid' : 'due', paid_at: feePaid >= 0 ? at(feePaid) : null });
      if (posted - 14 < 0) return;
      inv.status = 'bonus_locked';
      const bonus = Math.min(c.bonus, Math.round((views / 30000) * c.bonus / 500) * 500);
      const bonusPaid = posted - 16;
      raw.payments.push({ invitation_id: id, user_id, kind: 'bonus', amount: bonus, currency: c.currency, status: bonusPaid >= 0 ? 'paid' : 'due', paid_at: bonusPaid >= 0 ? at(bonusPaid) : null });
    });
  }
  return raw;
}
