'use client';

// Design review board for localhost only: every screen with sample data, side by side.
// In the live build this page renders nothing.

const PHONE = [
  { title: 'Home', note: 'Story card, money, live bonus meter, campaign posters', src: '/sm/?demo=1' },
  { title: 'Home · empty', note: 'Before her first invitation', src: '/sm/?demo=empty' },
  { title: 'Brief · new invitation', note: 'Accept / Not now', src: '/sm/brief/?id=i3&demo=1' },
  { title: 'Draft · send first version', note: 'Paste Drive link + note', src: '/sm/draft/?id=i5&demo=1' },
  { title: 'Draft · changes asked', note: 'Reviewer fixes + version 2', src: '/sm/draft/?id=i4&demo=1' },
  { title: 'Draft · approved, post it', note: 'Hashtag copy + post link', src: '/sm/draft/?id=i1&demo=1' },
  { title: 'Draft · posted', note: 'Fee on its way', src: '/sm/draft/?id=i2&demo=1' },
  { title: 'Earnings', note: 'Totals, mobile money, payments', src: '/sm/earnings/?demo=1' },
];

const DESKTOP = [
  { title: 'Admin · New campaign', note: 'Brief, pay cap, invite Super Moms', src: '/sm/admin/campaigns/new/?demo=1' },
  { title: 'Admin · Draft review', note: 'Queue, video, brief check, approve or ask for changes', src: '/sm/admin/review/?demo=1' },
  { title: 'Admin · Payments', note: 'To pay / overdue / paid, MoMo details, record the reference', src: '/sm/admin/payments/?demo=1' },
  { title: 'Admin · Members', note: 'Super Moms / Basic / Downgraded, upgrade and downgrade with reason', src: '/sm/admin/members/?demo=1' },
];

const frame: React.CSSProperties = { border: '1px solid var(--line)', borderRadius: 28, background: '#fff', overflow: 'hidden', boxShadow: '0 8px 24px rgba(10,28,56,.08)' };

function Label({ title, note }: { title: string; note: string }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{note}</div>
    </div>
  );
}

export default function ReviewBoard() {
  if (process.env.NODE_ENV !== 'development') return null;
  return (
    <main style={{ padding: '28px 32px 60px' }}>
      <h1 style={{ fontSize: 26, fontWeight: 600, letterSpacing: -0.4 }}>Super Moms · UI review</h1>
      <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 4 }}>
        Sample data. Every screen is live: scroll and click inside the frames. Buttons don&apos;t save anything.
      </p>

      <h2 style={{ fontSize: 18, fontWeight: 600, margin: '28px 0 14px' }}>Creator app (phone)</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28 }}>
        {PHONE.map((p) => (
          <div key={p.src}>
            <Label title={p.title} note={p.note} />
            <div style={{ ...frame, width: 390, height: 780 }}>
              <iframe src={p.src} title={p.title} style={{ width: 390, height: 780, border: 0, display: 'block' }} />
            </div>
          </div>
        ))}
      </div>

      <h2 style={{ fontSize: 18, fontWeight: 600, margin: '40px 0 14px' }}>Admin (desktop)</h2>
      {DESKTOP.map((p) => (
        <div key={p.src} style={{ marginBottom: 36 }}>
          <Label title={p.title} note={p.note} />
          <div style={{ ...frame, borderRadius: 14, width: 1280, maxWidth: '100%', height: 860 }}>
            <iframe src={p.src} title={p.title} style={{ width: '100%', height: 860, border: 0, display: 'block' }} />
          </div>
        </div>
      ))}
    </main>
  );
}
