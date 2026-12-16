// Sample profiles for the Members panel. Loaded only in sample mode (see src/lib/sample.ts).
import type { PanelCreator, Platform, Post, Profile } from '@/app/admin/members/ProfilePanel';

const sum = (posts: Post[], k: 'views' | 'likes' | 'comments' | 'shares') => posts.reduce((a, p) => a + p[k], 0);

/* ---------- sample data: steady numbers per creator, so the demo looks the same every time ---------- */
// Real public posts already in Lumio's video stats, so the sample grid plays real videos.
const DEMO_VIDEOS: Record<Platform, string[]> = {
  tiktok: [
    'https://www.tiktok.com/@mitchelcandy/video/7715088713109425416', // samples checked by eye 15 Dec: cheerful, no grief or bullying posts
    'https://www.tiktok.com/@wayua_mutuku/video/7649416532518292757',
    'https://www.tiktok.com/@mackaelyn.gabriel/video/7711683629662883093',
    'https://www.tiktok.com/@creme.backup/video/7690922742429846805',
    'https://www.tiktok.com/@mackaelyn.gabriel/video/7713541813587496213',
  ],
  instagram: [
    'https://www.instagram.com/reel/DgXmT7EIlus/',
    'https://www.instagram.com/reel/Dfha5i2k0p-/',
    'https://www.instagram.com/reel/DgPa02aBZ6-/',
    'https://www.instagram.com/p/DgiOfkkCEz-/',
    'https://www.instagram.com/reel/Dgzx034x6iJ/',
    'https://www.instagram.com/p/DgkdOjQiAyc/',
  ],
};
function seeded(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (n: number) => { h = (h * 1103515245 + 12345) >>> 0; return (h % 10000) / 10000 * n; };
}
export function demoProfile(c: PanelCreator, platforms: string[], isSuper: boolean): Profile {
  const r = seeded(c.id);
  const handle = (c.full_name ?? 'creator').toLowerCase().replace(/\s+/g, '.');
  const accounts: Profile['accounts'] = {};
  for (const p of platforms as Platform[]) {
    const scale = p === 'tiktok' ? 3 : 1;
    const posts: Post[] = Array.from({ length: 9 + Math.floor(r(6)) }, (_, i) => {
      const views = Math.round((800 + r(9000)) * scale);
      return {
        id: `${p}-${i}`, url: DEMO_VIDEOS[p][(i + Math.floor(r(6))) % DEMO_VIDEOS[p].length], thumb: null,
        published_at: new Date(Date.now() - (i * 4 + r(3)) * 86400_000).toISOString(),
        views, likes: Math.round(views * (0.06 + r(0.08))), comments: Math.round(views * 0.006), shares: Math.round(views * 0.004),
        ...(i === 1 && p === 'tiktok' ? { views: 0, likes: 0, comments: 0, shares: 0, noStats: true, reason: 'Other account: @another.creator' } : {}), // a submitted video with no numbers yet
        ...(i === 2 ? { views: 0, viewsHidden: true } : {}), // Instagram sent no views for this one
      };
    });
    accounts[p] = {
      handle: p === 'tiktok' ? `@${handle.replace('.', '_')}` : handle,
      photo: c.id === 'm1' ? '/sm/demo/avatar.jpg' : null,
      followers: Math.round((1200 + r(isSuper ? 16000 : 4000)) * scale),
      posts,
      growth: { views: Math.round(sum(posts, 'views') * (0.18 + r(0.2))), likes: Math.round(sum(posts, 'likes') * (0.15 + r(0.2))) },
    };
  }
  const campaigns = isSuper ? 2 + Math.floor(r(5)) : 0;
  const posted = Math.max(0, campaigns - 1);
  return { accounts, record: { campaigns, posted, firstTime: Math.max(0, posted - 1), onTime: posted, paid: posted * 25000 + Math.round(r(4)) * 25000, currency: c.country === 'kenya' ? 'KES' : 'UGX' } };
}
