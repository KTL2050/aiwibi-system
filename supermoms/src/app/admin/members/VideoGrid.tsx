'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { shortDate } from '@/lib/types';
import s from './ProfilePanel.module.css';

/*
  Her videos, playing in place — the same way Lumio basic does it (lumio-videos.js):
  · TikTok: TikTok's own player, muted and looping, while the tile is on screen;
    at most MAX_PLAYING at once. Off screen it pauses and keeps the player, so
    scrolling back resumes instantly instead of reloading.
  · Instagram: Instagram's embed, cropped to just the picture (it can't auto-play).
  · Anything else: the numbers on a plain tile.
  Every tile has an "Open" link to the post.
*/

export interface GridPost { id: string; url: string | null; thumb: string | null; published_at: string | null; views: number; likes: number; caption?: string; noStats?: boolean; viewsHidden?: boolean; reason?: string }

const MAX_PLAYING = 3;
const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const full = (n: number) => new Intl.NumberFormat('en-UG').format(n);

const tiktokId = (u: string | null) => String(u ?? '').match(/tiktok\.com\/.*\/video\/(\d+)/i)?.[1] ?? null;
function tiktokPlayer(id: string) {
  const p = new URLSearchParams({
    autoplay: '1', loop: '1', muted: '1', controls: '0', progress_bar: '0', play_button: '0',
    volume_control: '1', fullscreen_button: '0', timestamp: '0', music_info: '0',
    description: '0', rel: '0', native_context_menu: '0', closed_caption: '0',
  });
  return `https://www.tiktok.com/player/v1/${id}?${p}`;
}
function instagramEmbed(u: string | null) {
  const m = String(u ?? '').match(/instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (!m) return null;
  const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
  return `https://www.instagram.com/${kind}/${m[2]}/embed`;
}
const safeLink = (u: string | null) => { try { const x = new URL(String(u)); return x.protocol === 'https:' ? x.href : null; } catch { return null; } };

const Heart = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.3C1 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 2.8 1.4-1.7 3-2.8 5-2.8 3.6 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21z" /></svg>;
const Play = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>;

function Tile({ post, visible, playing, onVisible }: {
  post: GridPost; visible: boolean; playing: boolean; onVisible: (id: string, on: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const tt = tiktokId(post.url);
  const ig = tt ? null : instagramEmbed(post.url);
  const link = safeLink(post.url);
  // A player is created once and then kept, as soon as the tile is on screen. TikToks beyond the
  // first MAX_PLAYING load paused, so their tile shows a still frame instead of an empty box.
  const [loaded, setLoaded] = useState(false);
  const wantsLoad = (!!tt || !!ig) && visible;
  if (wantsLoad && !loaded) setLoaded(true);

  useEffect(() => {
    const el = box.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([en]) => onVisible(post.id, en.isIntersecting), { rootMargin: '150px' });
    io.observe(el);
    return () => io.disconnect();
  }, [post.id, onVisible]);

  // TikTok's player starts with sound, which browsers won't auto-play: once it is
  // ready, tell it to mute and play. Off screen: pause; back on screen: play.
  const send = useCallback((type: string) => {
    try { frame.current?.contentWindow?.postMessage({ type, value: null, 'x-tiktok-player': true }, '*'); } catch { /* player gone */ }
  }, []);
  const playingRef = useRef(playing);
  useEffect(() => {
    playingRef.current = playing;
    if (tt && loaded) send(playing ? 'play' : 'pause');
  }, [playing, loaded, tt, send]);
  useEffect(() => {
    if (!tt || !loaded) return;
    const kick = () => { send('mute'); send(playingRef.current ? 'play' : 'pause'); };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      let d = e.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
      if (d && d['x-tiktok-player'] && d.type === 'onPlayerReady') kick();
    };
    window.addEventListener('message', onMessage);
    const f = frame.current;
    const onLoad = () => setTimeout(kick, 1500); // in case "ready" was missed
    f?.addEventListener('load', onLoad);
    return () => { window.removeEventListener('message', onMessage); f?.removeEventListener('load', onLoad); };
  }, [tt, loaded, send]);

  const label = `${post.caption ? `${post.caption}'s video` : 'Video'}, ${post.noStats ? `no numbers yet${post.reason ? ` (${post.reason})` : ''}` : `${post.viewsHidden ? 'views not shared' : `${full(post.views)} views`}, ${full(post.likes)} likes`}`;
  return (
    <div ref={box} className={`${s.cell} ${post.thumb || tt || ig ? '' : s.cellPlain} ${loaded ? s.cellLive : ''}`} role="group" aria-label={label}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {post.thumb && <img src={post.thumb} alt="" loading="lazy" />}
      {!post.thumb && (tt || ig) && <span className={`${s.cellWait} ${ig ? s.cellWaitIg : ''}`} aria-hidden="true" />}
      {loaded && tt && (
        <iframe ref={frame} src={tiktokPlayer(tt)} className={s.frameTt} title="TikTok video" tabIndex={-1}
          allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
      )}
      {loaded && ig && (
        <iframe src={ig} className={s.frameIg} title="Instagram post" tabIndex={-1} scrolling="no" loading="lazy"
          allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
      )}
      {post.published_at && <span className={s.cellDate}>{shortDate(post.published_at)}</span>}
      {post.caption && <span className={s.cellCaption}>{post.caption}</span>}
      {link && <a className={s.cellOpen} href={link} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${tt ? 'TikTok' : ig ? 'Instagram' : 'the site'}`}>↗</a>}
      {post.noStats
        ? <span className={`${s.cellStats} ${s.cellReason}`} title={post.reason}><span>No numbers yet{post.reason && <small>{post.reason}</small>}</span></span>
        : <span className={s.cellStats}><span title={post.viewsHidden ? "Instagram doesn't share views for this post" : undefined}><Play />{post.viewsHidden ? '–' : compact(post.views)}</span><span><Heart />{compact(post.likes)}</span></span>}
    </div>
  );
}

export function VideoGrid({ posts, className }: { posts: GridPost[]; className?: string }) {
  const [visible, setVisible] = useState<Set<string>>(() => new Set());
  const onVisible = useCallback((id: string, on: boolean) => {
    setVisible((prev) => {
      if (prev.has(id) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  }, []);
  // The first few TikToks on screen may play; the rest wait their turn.
  const playingIds = new Set(posts.filter((p) => visible.has(p.id) && tiktokId(p.url)).slice(0, MAX_PLAYING).map((p) => p.id));

  return (
    <div className={`${s.grid} ${className ?? ''}`}>
      {posts.map((p) => <Tile key={p.id} post={p} visible={visible.has(p.id)} playing={playingIds.has(p.id)} onVisible={onVisible} />)}
    </div>
  );
}
