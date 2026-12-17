'use client';

import { useEffect, useState } from 'react';
import { initials, Skeleton, StarIcon } from '@/components/ui';
import { isoDay, lumioPostIds, postKey, statsAsOf, type StatRow } from '@/lib/lumioVideos';
import { getSupabase } from '@/lib/supabase';
import { titleCase } from '@/lib/useAdmin';
import { shortDate } from '@/lib/types';
import { VideoGrid } from './VideoGrid';
import s from './ProfilePanel.module.css';

export interface PanelCreator { id: string; full_name: string | null; email: string | null; country: string | null; created_at: string; avatar_url?: string | null }
export interface PanelMember { level: 'super_mom' | 'basic'; upgraded_at: string; downgraded_at: string | null }

export type Platform = 'instagram' | 'tiktok';
/** noStats: a Lumio video she submitted that has no numbers yet (shown, but not added to the totals). */
export interface Post { id: string; url: string | null; thumb: string | null; published_at: string | null; views: number; likes: number; comments: number; shares: number; noStats?: boolean; viewsHidden?: boolean; reason?: string }
interface Account { handle: string | null; photo: string | null; followers: number | null; posts: Post[]; growth: { views: number; likes: number } | null }
interface Record_ { campaigns: number; firstTime: number; onTime: number; posted: number; paid: number; currency: string }
export interface Profile { accounts: Partial<Record<Platform, Account>>; record: Record_ }

const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const full = (n: number) => new Intl.NumberFormat('en-UG').format(n);
const sum = (posts: Post[], k: 'views' | 'likes' | 'comments' | 'shares') => posts.reduce((a, p) => a + p[k], 0);

/* ---------- real data: Lumio's video numbers (all time), plus her Super Moms history ---------- */
// Only Lumio videos are shown: a Super Mom's panel shows the videos she posted
// for Super Moms campaigns; a Basic creator's shows the links she submitted on
// Lumio and her brand-hashtag videos. Personal videos are never shown.
async function loadProfile(c: PanelCreator, platforms: string[], campaignOnly: boolean): Promise<Profile> {
  const sb = getSupabase();
  const [saved, then, lumio, inv, subs, live] = await Promise.all([
    statsAsOf(isoDay(new Date()), c.id),
    statsAsOf(isoDay(new Date(Date.now() - 30 * 86400_000)), c.id),
    campaignOnly ? Promise.resolve(new Set<string>()) : lumioPostIds(c.id),
    sb.from('sm_invitations').select('id, status, posted_at, post_url, campaign:sm_campaigns(post_deadline)').eq('user_id', c.id),
    // Every Lumio video she submitted (link or hashtag), so the ones without numbers still show.
    campaignOnly ? Promise.resolve({ data: [], error: null }) : sb.from('submitted_content').select('platform, video_url, post_key, thumbnail_url, submitted_at').eq('user_id', c.id).limit(1000),
    // Latest PostPeer copy of her accounts (supabase/admin_live_posts.sql), like the old admin page.
    // If that function isn't there yet, the saved daily numbers are used alone.
    sb.rpc('admin_live_posts', { p_user: c.id }),
  ]);
  type Live = { platform: string; post_id: string | null; url: string | null; views: number | null; likes: number | null; comments: number | null; shares: number | null; published_at: string | null; thumb: string | null; fetched_at: string | null };
  const liveRows = (live.error ? [] : (live.data ?? []) as Live[]).filter((x) => x.post_id);
  // Numbers: the live copy first, then the saved daily numbers for anything it doesn't have.
  const nowMap = new Map(saved.map((x) => [`${x.platform}:${x.post_id}`, x]));
  for (const x of liveRows) nowMap.set(`${x.platform}:${x.post_id}`, { post_id: x.post_id as string, user_id: c.id, platform: x.platform, url: x.url, views: x.views as number, likes: Number(x.likes ?? 0), comments: Number(x.comments ?? 0), shares: Number(x.shares ?? 0), published_at: x.published_at }); // views stay empty when Instagram sent none
  const now = [...nowMap.values()];
  if (inv.error) throw inv.error;
  if (subs.error) throw subs.error;
  type Sub = { platform: string | null; video_url: string | null; post_key: string | null; thumbnail_url: string | null; submitted_at: string | null };
  const subPlat = (x: Sub): Platform | null => (x.platform === 'tiktok' || x.platform === 'instagram' ? x.platform : /tiktok\.com/i.test(x.video_url ?? '') ? 'tiktok' : /instagram\.com/i.test(x.video_url ?? '') ? 'instagram' : null);
  const submitted = (subs.data ?? []) as Sub[];
  // Short links (vt.tiktok.com/…) carry no video id: use the full link Lumio saved for them.
  const short = submitted.filter((x) => !x.post_key && !postKey(x.video_url) && x.video_url).map((x) => x.video_url as string);
  const res = short.length ? await sb.from('resolved_urls').select('raw_url, resolved_url').in('raw_url', short) : { data: [] };
  const fullOf = new Map(((res.data ?? []) as { raw_url: string; resolved_url: string | null }[]).map((r) => [r.raw_url, r.resolved_url]));
  // Links with no id and no saved full address (e.g. instagram.com/share/…): expand them once
  // with resolve-short-urls, like the old page; the function saves what it finds.
  const unknown = [...new Set(short.filter((u) => !fullOf.get(u)))];
  if (unknown.length) {
    const r = await sb.functions.invoke('resolve-short-urls', { body: { urls: unknown } });
    for (const [raw, full] of Object.entries((r.data?.resolved ?? {}) as Record<string, string>)) if (full && full !== raw) fullOf.set(raw, full);
  }
  const keyOf = (x: Sub) => x.post_key || postKey(x.video_url) || postKey(fullOf.get(x.video_url ?? ''));
  // @username and photo saved from PostPeer (supabase/social_accounts_profile.sql). Asked separately
  // so the panel still works if those columns aren't there yet.
  const who0 = await sb.from('social_accounts').select('platform, display_name, avatar_url').eq('user_id', c.id);
  const idOf = (p: string) => (who0.error ? null : (who0.data ?? []).find((x) => x.platform === p)) as { display_name: string | null; avatar_url: string | null } | null | undefined;

  // Campaign post links, to pick her Super Moms posts out of the tracked videos.
  const postLinks = ((inv.data ?? []) as { post_url: string | null }[]).map((i) => i.post_url).filter((u): u is string => !!u);
  const isCampaignPost = (x: StatRow) =>
    postLinks.some((u) => u.includes(x.post_id) || (!!x.url && u.split('?')[0].replace(/\/$/, '') === x.url.split('?')[0].replace(/\/$/, '')));
  const shown = (x: StatRow) => (campaignOnly ? isCampaignPost(x) : lumio.has(x.post_id));
  const before = new Map(then.map((x) => [`${x.platform}:${x.post_id}`, x]));

  const accounts: Profile['accounts'] = {};
  // Her connected platforms, plus any platform she submitted videos on.
  const all = [...new Set([...(platforms as Platform[]), ...submitted.map(subPlat).filter((x): x is Platform => !!x)])];
  for (const p of all) {
    const rows = now.filter((x) => x.platform === p && shown(x));
    const posts: Post[] = rows
      .map((x) => ({ id: x.post_id, url: x.url, thumb: null, published_at: x.published_at, views: Number(x.views ?? 0), viewsHidden: x.views == null, likes: Number(x.likes ?? 0), comments: Number(x.comments ?? 0), shares: Number(x.shares ?? 0) }));
    const have = new Set(posts.map((x) => x.id));
    // Why a submitted video has no numbers, when we can tell.
    const handleOf = (u: string | null | undefined) => String(u ?? '').match(/tiktok\.com\/@([^/?]+)/i)?.[1]?.toLowerCase() ?? null;
    const hers = new Set(now.filter((r) => r.platform === 'tiktok').map((r) => handleOf(r.url)).filter((h): h is string => !!h));
    // When Lumio last fetched this account's videos from PostPeer (nightly).
    const updated = liveRows.filter((r) => r.platform === p && r.fetched_at).map((r) => r.fetched_at as string).sort().pop() ?? null;
    const reasonOf = (x: Sub, key: string | null) => {
      const h = p === 'tiktok' ? handleOf(fullOf.get(x.video_url ?? '') ?? x.video_url) : null;
      if (h && hers.size && !hers.has(h)) return `Other account: @${h}`;
      if (!platforms.includes(p)) return `${p === 'tiktok' ? 'TikTok' : 'Instagram'} not connected`;
      if (!key) return "Link can't be read";
      if (updated && x.submitted_at && new Date(x.submitted_at) > new Date(updated)) return 'Added after last update: numbers come tonight';
      return 'Not found on her account';
    };
    for (const x of submitted) {
      const key = keyOf(x);
      if (subPlat(x) !== p || (key && have.has(key))) continue;
      if (key) have.add(key);
      posts.push({ id: key ?? x.video_url ?? String(posts.length), url: x.video_url, thumb: x.thumbnail_url, published_at: x.submitted_at, views: 0, likes: 0, comments: 0, shares: 0, noStats: true, reason: reasonOf(x, key) });
    }
    posts.sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''));
    const old = rows.map((x) => before.get(`${x.platform}:${x.post_id}`)).filter((x): x is StatRow => !!x);
    const who = idOf(p);
    const name = who?.display_name?.trim() || null;
    accounts[p] = {
      handle: name && !/\s/.test(name) && !name.startsWith('@') ? `@${name}` : name,
      photo: who?.avatar_url ?? null,
      followers: null, posts, // followers: PostPeer's free account list doesn't include them
      growth: posts.length ? {
        views: sum(posts, 'views') - old.reduce((a, o) => a + Number(o.views ?? 0), 0),
        likes: sum(posts, 'likes') - old.reduce((a, o) => a + Number(o.likes ?? 0), 0),
      } : null,
    };
  }

  const invs = (inv.data ?? []) as unknown as { id: string; status: string; posted_at: string | null; campaign: { post_deadline: string | null } | null }[];
  const ids = invs.map((i) => i.id);
  const [drafts, pay] = ids.length
    ? await Promise.all([
        sb.from('sm_drafts').select('invitation_id, version, decision').in('invitation_id', ids),
        sb.from('sm_payments').select('amount, currency, status').eq('user_id', c.id),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  const postedInv = invs.filter((i) => i.status === 'posted' || i.status === 'bonus_locked');
  const paidRows = (pay.data ?? []).filter((x: { status: string }) => x.status === 'paid') as { amount: number; currency: string }[];
  return {
    accounts,
    record: {
      campaigns: invs.filter((i) => !['declined', 'cancelled', 'invited'].includes(i.status)).length,
      posted: postedInv.length,
      firstTime: (drafts.data ?? []).filter((d: { version: number; decision: string | null }) => d.version === 1 && d.decision === 'approved').length,
      onTime: postedInv.filter((i) => i.posted_at && i.campaign?.post_deadline && i.posted_at.slice(0, 10) <= i.campaign.post_deadline).length,
      paid: paidRows.reduce((a, x) => a + Number(x.amount), 0),
      currency: paidRows[0]?.currency ?? (c.country === 'kenya' ? 'KES' : 'UGX'),
    },
  };
}


export function ProfilePanel({ creator, member, platforms, demo, onClose }: {
  creator: PanelCreator; member?: PanelMember; platforms: string[]; demo?: boolean; onClose: () => void;
}) {
  const isSuper = member?.level === 'super_mom';
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Platform | null>(null);
  const [badPhoto, setBadPhoto] = useState<string | null>(null); // an expired photo link falls back to initials
  // Buttons for every platform with an account or submitted videos; open on one that has videos.
  const tabs = profile ? (Object.keys(profile.accounts) as Platform[]) : (platforms as Platform[]);
  const tab = chosen ?? (profile ? tabs.find((p) => profile.accounts[p]?.posts.length) : undefined) ?? tabs[0] ?? null;

  const platformKey = platforms.join(','); // a new [] each render must not reload the panel
  useEffect(() => {
    let cancelled = false;
    const list = platformKey ? platformKey.split(',') : [];
    (demo && (process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') ? import('@/demo/profile').then((d) => d.demoProfile(creator, list, isSuper)) : loadProfile(creator, list, isSuper))
      .then((p) => { if (!cancelled) setProfile(p); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load her profile'); });
    return () => { cancelled = true; };
  }, [creator, platformKey, demo, isSuper]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const acc = tab ? profile?.accounts[tab] : undefined;
  const pic = creator.avatar_url || acc?.photo || null; // her own upload first, then the account photo
  const posts = acc?.posts ?? [];
  const likes = sum(posts, 'likes');
  const views = sum(posts, 'views');
  const rec = profile?.record;

  return (
    <>
      <div className={s.scrim} onClick={onClose} aria-hidden="true" />
      <aside className={s.panel} role="dialog" aria-modal="true" aria-label={`${creator.full_name ?? 'Creator'} profile`}>
        <div className={s.bar}>
          <button type="button" className={s.iconBtn} onClick={onClose} aria-label="Close profile" autoFocus>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          <div className={s.handle}>
            <span>{acc?.handle ?? creator.full_name ?? 'Creator'}</span>
            {isSuper && <StarIcon size={14} color="var(--marigold-deep)" />}
          </div>
          <span style={{ width: 40 }} />
        </div>

        <div className={s.head}>
          <span className={`${s.ring} ${isSuper ? '' : s.ringBasic}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {pic && pic !== badPhoto ? <img src={pic} alt="" onError={() => setBadPhoto(pic)} /> : <span className={s.initials}>{initials(creator.full_name)}</span>}
          </span>
          <div className={s.counts}>
            <div><div className={s.countValue}>{profile ? posts.length : '–'}</div><div className={s.countLabel}>videos</div></div>
            <div><div className={s.countValue}>{profile ? compact(views) : '–'}</div><div className={s.countLabel}>views</div></div>
            <div><div className={s.countValue}>{profile ? compact(likes) : '–'}</div><div className={s.countLabel}>likes</div></div>
          </div>
        </div>

        <div className={s.bio}>
          <div className={s.name}>{creator.full_name ?? 'No name'}</div>
          <span className={`${s.badge} ${isSuper ? '' : s.badgeBasic}`}>
            {isSuper ? <><StarIcon size={11} color="var(--marigold-deep)" />Super Mom since {shortDate(member!.upgraded_at)}</>
              : member?.downgraded_at ? `Downgraded ${shortDate(member.downgraded_at)}` : 'Basic creator'}
          </span>
          {creator.country && <div className={s.line}>📍 {titleCase(creator.country)}</div>}
          {creator.email && <div className={s.line}>✉️ <a className={s.link} href={`mailto:${creator.email}`}>{creator.email}</a></div>}
          <div className={`${s.line} ${s.tagline}`}>On Lumio since {shortDate(creator.created_at)}</div>
        </div>

        {tabs.length > 1 && (
          <div className={s.platforms} role="tablist" aria-label="Account">
            {tabs.map((p) => (
              <button key={p} type="button" role="tab" aria-selected={tab === p} className={`${s.platform} ${tab === p ? s.platformOn : ''}`} onClick={() => setChosen(p)}>
                {p === 'tiktok' ? 'TikTok' : 'Instagram'}
              </button>
            ))}
          </div>
        )}
        {!demo && profile && (!acc?.handle || !pic) && <p className={s.note}>Photo and @username show once Lumio saves them from the connected account (overnight).</p>}

        {error ? <div className={s.fail}>Couldn&apos;t load her numbers: {error}</div> : !profile ? (
          <div className={s.loading}><Skeleton height={120} /><Skeleton height={220} /></div>
        ) : !tab ? (
          <div className={s.section}><p className={s.empty}>She hasn&apos;t connected Instagram or TikTok yet, so there are no videos to show.</p></div>
        ) : (
          <>
            <section className={s.section} aria-label="Totals">
              <div className={s.sectionTitle}>Totals <span>{tab === 'tiktok' ? 'TikTok' : 'Instagram'} · {isSuper ? 'Super Moms posts' : 'Lumio videos'}</span></div>
              <div className={s.tiles}>
                <div className={s.tile}><div className={s.tileValue}>{compact(views)}{acc?.growth && acc.growth.views > 0 && <span className={s.up}>+{compact(acc.growth.views)}</span>}</div><div className={s.tileLabel}>total views · green = last 30 days</div></div>
                <div className={s.tile}><div className={s.tileValue}>{compact(likes)}{acc?.growth && acc.growth.likes > 0 && <span className={s.up}>+{compact(acc.growth.likes)}</span>}</div><div className={s.tileLabel}>total likes · green = last 30 days</div></div>
                <div className={s.tile}><div className={s.tileValue}>{compact(sum(posts, 'comments'))}</div><div className={s.tileLabel}>comments</div></div>
                <div className={s.tile}><div className={s.tileValue}>{compact(sum(posts, 'shares'))}</div><div className={s.tileLabel}>shares</div></div>
              </div>

              {posts.length === 0 ? <p className={s.empty}>{isSuper ? 'No Super Moms posts on this account yet.' : 'No Lumio videos (submitted links or hashtag videos) on this account yet.'}</p> : (
                <VideoGrid posts={posts.slice(0, 12)} />
              )}
              {posts.some((x) => x.noStats) && (
                <p className={s.note}>{posts.filter((x) => x.noStats).length} of these {posts.length} videos {posts.filter((x) => x.noStats).length === 1 ? 'has' : 'have'} no numbers yet: posted from an account that isn&apos;t connected, or not collected yet. Totals count only videos with numbers.</p>
              )}
            </section>
          </>
        )}

        {rec && (
          <section className={s.section} aria-label="Super Moms record">
            <div className={s.sectionTitle}>Super Moms record</div>
            {rec.campaigns === 0 ? <p className={s.empty}>No paid campaigns yet.</p> : (
              <div className={s.record}>
                <div className={s.recordRow}><span>Campaigns taken</span><b>{rec.campaigns}</b></div>
                <div className={s.recordRow}><span>Videos posted</span><b>{rec.posted}</b></div>
                <div className={s.recordRow}><span>Drafts approved first time</span><b>{rec.firstTime}</b></div>
                <div className={s.recordRow}><span>Posted on time</span><b>{rec.onTime} of {rec.posted}</b></div>
                <div className={s.recordRow}><span>Paid to her</span><b>{rec.currency} {full(rec.paid)}</b></div>
              </div>
            )}
          </section>
        )}
        <div className={s.foot} />
      </aside>
    </>
  );
}
