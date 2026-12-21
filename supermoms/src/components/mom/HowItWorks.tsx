'use client';

import { useEffect, useRef, useState } from 'react';
import s from './howItWorks.module.css';

/*
  "How it works": 7 swipeable cards that teach a Super Mom her side, each with a real
  screen (sample data, public/how/1-7.jpg). MomMenu opens it by itself on her first
  visit on this phone (remembered in localStorage) and from "How it works" in the menu.
*/

export const HOW_SEEN_KEY = 'sm_how_seen';

const CARDS: { title: string; text: string; alt: string }[] = [
  { title: "You're invited", text: 'When a brand picks you, a paid campaign appears on your Dashboard and your phone buzzes.', alt: 'Example: a new paid campaign in her notifications' },
  { title: 'Read the brief and accept', text: 'See what to film, your fee and your bonus. Tap Accept brief.', alt: 'Example: the campaign brief with Accept brief' },
  { title: 'Send your draft', text: "Choose your video from your gallery and send it to us. Don't post it yet.", alt: 'Example: the Send your draft form' },
  { title: 'Fix it if we ask', text: "Got changes? Fix them and send version 2. Once it's approved, you're ready to post.", alt: 'Example: changes asked on a draft' },
  { title: 'Post with the hashtag', text: 'Post on Instagram with the campaign hashtag, then paste the link to your post.', alt: 'Example: Post it now, with the hashtag to copy' },
  { title: 'Get paid, then earn a bonus', text: 'Your fee reaches your mobile money within 3 days. Likes, comments, saves and shares over 14 days earn your bonus.', alt: "Example: You've been paid" },
  { title: 'Track it all', text: 'See your money in Earnings and your campaigns in My campaigns.', alt: 'Example: the Earnings page' },
];

export function HowItWorks({ onClose }: { onClose: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState(0);
  const last = at === CARDS.length - 1;

  useEffect(() => {
    nextBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = before; };
  }, [onClose]);

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const card = el.children[i] as HTMLElement | undefined;
    if (!card) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Snapping stops a smooth scroll in Chrome, so it is off while the card slides in.
    el.style.scrollSnapType = 'none';
    el.scrollTo({ left: card.offsetLeft, behavior: smooth ? 'smooth' : 'auto' });
    const back = () => { el.style.scrollSnapType = ''; };
    el.addEventListener('scrollend', back, { once: true });
    setTimeout(back, 700);
  };

  return (
    <div className={s.wrap} role="dialog" aria-modal="true" aria-labelledby="how-title">
      <div className={s.box}>
        <div className={s.top}>
          <span id="how-title" className={s.kicker}>How it works</span>
          {!last && <button type="button" className={s.skip} onClick={onClose}>Skip</button>}
        </div>

        <div ref={track} className={s.track} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {CARDS.map((c, i) => (
            <section key={c.title} className={s.card} aria-label={`Step ${i + 1} of ${CARDS.length}`} aria-hidden={i !== at}>
              <div className={s.phone}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/sm/how/${i + 1}.jpg`} alt={c.alt} width={600} height={1298} loading={i < 2 ? 'eager' : 'lazy'} />
              </div>
              <div className={s.words}>
                <span className={s.step}>Step {i + 1} of {CARDS.length}</span>
                <h2 className={s.title}>{c.title}</h2>
                <p className={s.text}>{c.text}</p>
              </div>
            </section>
          ))}
        </div>

        <div className={s.bottom}>
          <div className={s.dots}>
            {CARDS.map((c, i) => (
              <button key={c.title} type="button" className={`${s.dot} ${i === at ? s.dotOn : ''}`} onClick={() => go(i)}
                aria-label={`Go to step ${i + 1}`} aria-current={i === at ? 'step' : undefined} />
            ))}
          </div>
          <button ref={nextBtn} type="button" className={s.next} onClick={() => (last ? onClose() : go(at + 1))}>
            {last ? "Let's go" : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
