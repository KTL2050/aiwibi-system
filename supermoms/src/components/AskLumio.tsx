'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { getSupabase } from '@/lib/supabase';
import { applyUseText, canUse, getAskLumioContext, type UseField } from '@/lib/askLumio';
import s from './askLumio.module.css';

/*
  Ask Lumio: the round chat button on every Super Moms screen, for admins and
  Super Moms (nobody else sees it). Questions go to the ask-lumio edge function,
  which answers from the weekly trend summary, how Lumio works, tiers, rewards
  and the product notes in Settings. On the admin campaign form, suggested
  briefs / do's / don'ts come with "Use this" buttons that fill the form.
*/

type Who = 'admin' | 'mom';
interface Use { brief: string; dos: string; donts: string }
interface Msg { role: 'user' | 'assistant'; text: string; use?: Use | null }
interface ChatRow { id: string; title: string | null; updated_at: string }

const isPreview = () => process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1';

const STARTERS: Record<Who | 'form', string[]> = {
  form: [
    'Write a brief, do\u2019s and don\u2019ts for this campaign',
    'Which video format would work best for this product right now?',
    'Suggest 5 hooks for the first 3 seconds',
  ],
  admin: [
    'Which creators got the most views in the last 30 days?',
    'What\u2019s trending in baby videos this week?',
    'Which creators have gone quiet?',
    'Give me 3 campaign ideas for baby wipes',
  ],
  mom: [
    'How are my videos doing this month?',
    'Give me a video idea for this week',
    'How do I film a good video with my phone?',
    'How do points and payments work?',
  ],
};

const USE_LABEL: Record<UseField, string> = { brief: 'brief', dos: 'do\u2019s', donts: 'don\u2019ts' };

/** Admin or Super Mom? Null while checking, or for anyone else (no button). */
function useWho() {
  const [who, setWho] = useState<Who | null>(null);
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (isPreview()) {
        const q = new URLSearchParams(window.location.search).get('demo') ?? sessionStorage.getItem('sm_demo');
        if (q) { if (!cancelled) { setDemo(true); setWho(window.location.pathname.includes('/admin') ? 'admin' : 'mom'); } return; }
      }
      try {
        const sb = getSupabase();
        const { data: { session } } = await sb.auth.getSession();
        if (!session) return;
        const { data: p } = await sb.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
        if (p?.role === 'admin' || p?.role === 'superadmin') { if (!cancelled) setWho('admin'); return; }
        const { data: isSm } = await sb.rpc('sm_is_super_mom');
        if (isSm === true && !cancelled) setWho('mom');
      } catch { /* no button */ }
    })();
    return () => { cancelled = true; };
  }, []);
  return { who, demo };
}

function demoReply(text: string, onForm: boolean): { answer: string; use: Use | null } {
  if (onForm) {
    return {
      answer: 'Here\u2019s a starting point based on this week\u2019s trends: a calm "morning routine" video works well for baby lotion right now. Moms show the real moment, then the product in their hands. You can drop each part straight into the form below.',
      use: {
        brief: 'Film a calm morning moment with your baby: bath or nappy change, then applying the lotion.\nShow the pack clearly in the first 3 seconds, and say in your own words how it feels on your baby\u2019s skin.',
        dos: '- Show the pack in the first 3 seconds\n- Film in natural daylight\n- Talk the way you normally talk to your friends',
        donts: '- Don\u2019t say the lotion treats or cures anything\n- Don\u2019t show other baby-care brands\n- Don\u2019t leave your baby alone on a bed or table',
      },
    };
  }
  return { answer: `Sample answer (preview only) to: "${text}"\n\n- Start with your baby\u2019s face in the first second\n- Keep it 15\u201330 seconds\n- Film by a window for soft light`, use: null };
}

export function AskLumio() {
  const { who, demo } = useWho();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [chatId, setChatId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [used, setUsed] = useState<Record<string, boolean>>({});
  const [onForm, setOnForm] = useState(false);
  const [slow, setSlow] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);
  // After a few seconds the answer is usually waiting on a look-up in Lumio's data.
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setSlow(true), 4000);
    return () => { clearTimeout(t); setSlow(false); };
  }, [busy]);

  const openPanel = () => {
    setOnForm(getAskLumioContext().page === 'campaign_form');
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const newChat = () => { setChatId(null); setMsgs([]); setError(null); setUsed({}); setView('chat'); };

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const ctx = getAskLumioContext();
    setOnForm(ctx.page === 'campaign_form');
    setMsgs((m) => [...m, { role: 'user', text: question }]);
    setText('');
    setBusy(true);
    setError(null);
    try {
      let reply: { answer: string; use: Use | null };
      if (demo && isPreview()) {
        await new Promise((r) => setTimeout(r, 900));
        reply = demoReply(question, ctx.page === 'campaign_form');
        setRemaining((r) => Math.max(0, (r ?? (who === 'admin' ? 30 : 10)) - 1));
      } else {
        const { data, error: fnError } = await getSupabase().functions.invoke('ask-lumio', {
          body: { chatId, text: question, ...ctx },
        });
        if (fnError) {
          // The function's own message (limit reached, busy…) is in the response body.
          let msg = 'Ask Lumio couldn\u2019t answer just now. Please try again.';
          try { const b = await (fnError as { context?: Response }).context?.json(); if (b?.error) msg = b.error; if (typeof b?.remaining === 'number') setRemaining(b.remaining); } catch { /* keep default */ }
          throw new Error(msg);
        }
        const res = data as { chatId: string; reply: { answer: string; use: Use | null }; remaining: number };
        setChatId(res.chatId);
        setRemaining(res.remaining);
        reply = res.reply;
      }
      setMsgs((m) => [...m, { role: 'assistant', text: reply.answer, use: reply.use }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
      setMsgs((m) => m.slice(0, -1));
      setText(question);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => { e.preventDefault(); send(text); };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); }
  };

  const loadChats = useCallback(async () => {
    setView('history');
    setChats(null);
    if (demo) { setChats([]); return; }
    try {
      const { data, error: e } = await getSupabase().from('ask_lumio_chats').select('id, title, updated_at').order('updated_at', { ascending: false }).limit(20);
      if (e) throw e;
      setChats((data ?? []) as ChatRow[]);
    } catch { setChats([]); }
  }, [demo]);

  const openChat = async (c: ChatRow) => {
    setError(null);
    try {
      const { data, error: e } = await getSupabase().from('ask_lumio_messages').select('role, text, use_text').eq('chat_id', c.id).order('id');
      if (e) throw e;
      setMsgs((data ?? []).map((r: { role: 'user' | 'assistant'; text: string; use_text: Use | null }) => ({ role: r.role, text: r.text, use: r.use_text })));
      setChatId(c.id);
      setUsed({});
      setView('chat');
    } catch { setError('Couldn\u2019t open that chat.'); }
  };

  const fill = (i: number, field: UseField, value: string) => {
    applyUseText(field, value);
    setUsed((u) => ({ ...u, [`${i}-${field}`]: true }));
  };

  if (!who) return null;
  const starters = onForm && who === 'admin' ? STARTERS.form : STARTERS[who];

  return (
    <>
      {!open && (
        <button type="button" className={s.fab} onClick={openPanel} aria-label="Ask Lumio">
          <Spark />
          <span className={s.fabLabel}>Ask Lumio</span>
        </button>
      )}

      {open && (
        <section className={s.panel} role="dialog" aria-label="Ask Lumio">
          <header className={s.head}>
            <div className={s.title}>
              <Spark />
              <div><b>Ask Lumio</b><span>Your Lumio data, trends, filming and campaigns</span></div>
            </div>
            <div className={s.headBtns}>
              <button type="button" onClick={view === 'history' ? () => setView('chat') : loadChats}>{view === 'history' ? 'Back' : 'Chats'}</button>
              <button type="button" onClick={newChat}>New chat</button>
              <button type="button" className={s.close} onClick={() => setOpen(false)} aria-label="Close">×</button>
            </div>
          </header>

          {view === 'history' ? (
            <div className={s.body}>
              {chats === null ? <p className={s.quiet}>Loading…</p> : chats.length === 0 ? <p className={s.quiet}>No chats yet.</p> : (
                <ul className={s.chatList}>
                  {chats.map((c) => (
                    <li key={c.id}><button type="button" onClick={() => openChat(c)}>
                      <b>{c.title || 'Chat'}</b>
                      <span>{new Date(c.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              <div className={s.body} aria-live="polite">
                {msgs.length === 0 && (
                  <div className={s.empty}>
                    <p>{who === 'admin'
                      ? (onForm ? 'Ask for a brief, do\u2019s and don\u2019ts for the campaign you\u2019re writing. You can drop the answer straight into the form.' : 'Ask about your creators, videos, campaigns and payments, trends in baby videos, or how Lumio works.')
                      : 'Ask how your videos are doing, for video ideas, filming tips, or how Lumio works.'}</p>
                    <div className={s.starters}>
                      {starters.map((q) => <button key={q} type="button" onClick={() => send(q)} disabled={busy}>{q}</button>)}
                    </div>
                  </div>
                )}
                {msgs.map((m, i) => (
                  <div key={i} className={m.role === 'user' ? s.mine : s.theirs}>
                    <p>{m.text}</p>
                    {m.use && canUse() && (
                      <div className={s.uses}>
                        {(['brief', 'dos', 'donts'] as UseField[]).filter((f) => m.use?.[f]).map((f) => (
                          <div key={f} className={s.use}>
                            <div className={s.useHead}>
                              <b>Suggested {USE_LABEL[f]}</b>
                              <button type="button" onClick={() => fill(i, f, m.use![f])} disabled={used[`${i}-${f}`]}>
                                {used[`${i}-${f}`] ? 'Added to the form' : `Use as ${USE_LABEL[f]}`}
                              </button>
                            </div>
                            <p>{m.use![f]}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {busy && <div className={s.theirs}><p className={s.typing}>{slow ? 'Looking at Lumio data…' : 'Thinking…'}</p></div>}
                <div ref={endRef} />
              </div>

              <form className={s.foot} onSubmit={submit}>
                {error && <p role="alert" className={s.error}>{error}</p>}
                <div className={s.inputRow}>
                  <textarea ref={inputRef} rows={1} value={text} maxLength={1500} placeholder="Type your question…" aria-label="Your question"
                    onChange={(e) => setText(e.target.value)} onKeyDown={onKey} disabled={busy} />
                  <button type="submit" className={s.send} disabled={busy || !text.trim()} aria-label="Send">➤</button>
                </div>
                <p className={s.small}>
                  {remaining !== null ? `${remaining} question${remaining === 1 ? '' : 's'} left today · ` : ''}Answers can be wrong; check amounts and dates on the brief.
                </p>
              </form>
            </>
          )}
        </section>
      )}
    </>
  );
}

function Spark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2zm7 11l.9 2.6 2.6.9-2.6.9L19 20l-.9-2.6-2.6-.9 2.6-.9L19 13z" />
    </svg>
  );
}
