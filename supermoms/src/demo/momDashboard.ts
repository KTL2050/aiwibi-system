// Sample data for a Super Mom's own Dashboard. Loaded only in sample mode (local preview).
import type { StatRow } from '@/lib/lumioVideos';
import type { MomDash } from '@/lib/momDashboard';

const DAY = 86400_000;
// Real TikTok videos already used as samples elsewhere, so the top videos play.
const TT = [
  ['mitchelcandy', '7715088713109425416'], ['wayua_mutuku', '7649416532518292757'], ['mackaelyn.gabriel', '7711683629662883093'],
  ['creme.backup', '7690922742429846805'], ['mackaelyn.gabriel', '7713541813587496213'],
];

export function demoMomDash(): MomDash {
  let x = 7;
  const r = () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; };
  const now: StatRow[] = []; const then: StatRow[] = [];
  for (let i = 0; i < 16; i++) {
    const tiktok = i % 4 !== 3;
    const id = tiktok && i < TT.length ? TT[i][1] : `demo${i}`;
    const url = tiktok ? `https://www.tiktok.com/@${i < TT.length ? TT[i][0] : 'grace'}/video/${id}` : `https://www.instagram.com/reel/demo${i}/`;
    const posted = Date.now() - (2 + i * 5 + Math.floor(r() * 4)) * DAY;
    const views = Math.round((i < TT.length ? 9000 : 1200) * (0.4 + r()) * (1 + (16 - i) / 8));
    const row: StatRow = {
      post_id: id, user_id: 'demo-mom', platform: tiktok ? 'tiktok' : 'instagram', url,
      views, likes: Math.round(views * (0.05 + r() * 0.06)), comments: Math.round(views * 0.004), shares: Math.round(views * 0.003),
      published_at: new Date(posted).toISOString(),
    };
    now.push(row);
    if (posted < Date.now() - 30 * DAY) then.push({ ...row, views: Math.round(row.views * 0.8), likes: Math.round(row.likes * 0.85) });
  }
  return {
    now, then, submitted: 16, spent: 300,
    tiers: [
      { key: 'bronze', name: 'Bronze', min_points: 1000, reward_title: 'Wipes gift pack', sort_order: 1 },
      { key: 'silver', name: 'Silver', min_points: 2500, reward_title: 'Diaper bundle', sort_order: 2 },
      { key: 'gold', name: 'Gold', min_points: 5000, reward_title: 'Mama hamper', sort_order: 3 },
    ],
  };
}
