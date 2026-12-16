// Sample data for the Dashboard page. Loaded only in sample mode (see src/lib/sample.ts).
import type { DashRaw, DashRow } from '@/lib/lumioCreators';

const DAY = 86400_000;
const NAMES = [
  'Grace Namugga', 'Esther Nakato', 'Brenda Atim', 'Sarah Achieng', 'Ruth Nabirye', 'Joan Akello', 'Faith Wanjiru',
  'Mercy Auma', 'Doreen Nalwoga', 'Patience Kemigisha', 'Agnes Mutoni', 'Lydia Njeri', 'Harriet Namubiru', 'Irene Adongo',
  'Winnie Nankya', 'Peace Ainembabazi', 'Juliet Kyomugisha', 'Annet Babirye',
];
// Real TikTok videos already used as samples in the profile panel, so the grid plays.
const TT = [
  ['mitchelcandy', '7715088713109425416'], ['wayua_mutuku', '7649416532518292757'], ['mackaelyn.gabriel', '7711683629662883093'],
  ['creme.backup', '7690922742429846805'], ['mackaelyn.gabriel', '7713541813587496213'],
];

function seeded(seed: number) {
  let x = seed;
  return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; };
}

export function demoDashboard(): DashRaw {
  const r = seeded(42);
  const now = Date.now();
  const moms = NAMES.map((name, i) => ({
    id: `m${i}`,
    full_name: name,
    email: `${name.split(' ')[0].toLowerCase()}@example.com`,
    country: i % 5 === 4 ? 'kenya' : 'uganda',
    brand: i % 6 === 5 ? 'unclebills' : 'aiwibi',
    created_at: new Date(now - (20 + i * 9) * DAY).toISOString(),
    level: (i < 5 ? 'super' : 'basic') as 'super' | 'basic',
    photo: null,
    member: i < 5 ? { level: 'super_mom' as const, upgraded_at: new Date(now - (10 + i * 4) * DAY).toISOString(), downgraded_at: null } : undefined,
    platforms: ['tiktok', 'instagram'],
  }));
  const rowsNow: DashRow[] = [];
  const rowsThen: DashRow[] = [];
  const lumio = new Set<string>();
  let n = 0;
  moms.forEach((m, mi) => {
    const count = 4 + Math.floor(r() * 9);
    for (let k = 0; k < count; k++) {
      const platform = r() < 0.72 ? 'tiktok' : 'instagram';
      const age = Math.floor(r() * 84);
      const views = Math.round((mi < 5 ? 9000 : 3500) * (0.2 + r() * 2.4));
      const id = platform === 'tiktok' && n < TT.length ? TT[n][1] : `${platform}-${mi}-${k}`;
      const url = platform === 'tiktok' && n < TT.length ? `https://www.tiktok.com/@${TT[n][0]}/video/${TT[n][1]}` : null;
      if (platform === 'tiktok' && n < TT.length) n++;
      const row: DashRow = {
        post_id: id, user_id: m.id, platform, url,
        views, likes: Math.round(views * (0.04 + r() * 0.06)), comments: Math.round(views * 0.004), shares: Math.round(views * 0.002),
        published_at: new Date(now - age * DAY).toISOString(),
      };
      rowsNow.push(row);
      if (age > 30) rowsThen.push({ ...row, views: Math.round(views * 0.8), likes: Math.round(row.likes * 0.8) });
      if (url || r() < 0.45) lumio.add(id);
    }
  });
  return { moms, now: rowsNow, then: rowsThen, lumio, sm: { live: 3, review: 7, due: 6 } };
}
