// Sample data for the Payments page. Loaded only in sample mode (see src/lib/sample.ts).
const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();
const dayFromNow = (d: number) => daysAgo(-d).slice(0, 10);

export const DEMO_ROWS = [
  { id: 'py1', user_id: 'm1', kind: 'fee', amount: 25000, currency: 'UGX', points: null, status: 'due', due_date: dayFromNow(-1), reference: null, paid_at: null,
    invitation: { post_url: 'https://www.instagram.com/reel/demo1/', campaign: { name: 'Sun-safe day out' } }, creator: { full_name: 'Grace Namugga' } },
  { id: 'py2', user_id: 'm3', kind: 'fee', amount: 25000, currency: 'UGX', points: null, status: 'due', due_date: dayFromNow(2), reference: null, paid_at: null,
    invitation: { post_url: 'https://www.instagram.com/reel/demo2/', campaign: { name: 'Wipe-time routine' } }, creator: { full_name: 'Esther Nakato' } },
  { id: 'py3', user_id: 'm4', kind: 'bonus', amount: 86400, currency: 'UGX', points: 1728, status: 'due', due_date: dayFromNow(3), reference: null, paid_at: null,
    invitation: { post_url: 'https://www.instagram.com/reel/demo3/', campaign: { name: 'Papaya fresh' } }, creator: { full_name: 'Brenda Atim' } },
  { id: 'py4', user_id: 'm1', kind: 'bonus', amount: 115000, currency: 'UGX', points: 2300, status: 'paid', due_date: null, reference: 'MM-48213', paid_at: daysAgo(2),
    invitation: { post_url: null, campaign: { name: 'Morning routine' } }, creator: { full_name: 'Grace Namugga' } },
  { id: 'py5', user_id: 'm7', kind: 'fee', amount: 40000, currency: 'UGX', points: null, status: 'due', due_date: dayFromNow(-2), reference: null, paid_at: null,
    invitation: { post_url: 'https://www.tiktok.com/@demo/video/5', campaign: { name: 'Papaya fresh' } }, creator: { full_name: 'Faith Nalwoga' } },
  { id: 'py6', user_id: 'm15', kind: 'fee', amount: 25000, currency: 'UGX', points: null, status: 'due', due_date: dayFromNow(1), reference: null, paid_at: null,
    invitation: { post_url: 'https://www.instagram.com/reel/demo6/', campaign: { name: 'Sun-safe day out' } }, creator: { full_name: 'Shamim Nakawooya' } },
  { id: 'py7', user_id: 'm9', kind: 'bonus', amount: 125000, currency: 'UGX', points: 2610, status: 'due', due_date: dayFromNow(3), reference: null, paid_at: null,
    invitation: { post_url: 'https://www.instagram.com/reel/demo7/', campaign: { name: 'Wipe-time routine' } }, creator: { full_name: 'Doreen Namutebi' } },
  { id: 'py8', user_id: 'm8', kind: 'fee', amount: 25000, currency: 'UGX', points: null, status: 'paid', due_date: null, reference: 'MM-48190', paid_at: daysAgo(4),
    invitation: { post_url: null, campaign: { name: 'Bath-time calm' } }, creator: { full_name: 'Patience Akello' } },
  { id: 'py9', user_id: 'm3', kind: 'bonus', amount: 98500, currency: 'UGX', points: 1970, status: 'paid', due_date: null, reference: 'MM-48077', paid_at: daysAgo(6),
    invitation: { post_url: null, campaign: { name: 'First steps, fresh skin' } }, creator: { full_name: 'Esther Nakato' } },
  { id: 'py10', user_id: 'm9', kind: 'fee', amount: 25000, currency: 'UGX', points: null, status: 'paid', due_date: null, reference: 'MM-47990', paid_at: daysAgo(9),
    invitation: { post_url: null, campaign: { name: 'Sun-safe day out' } }, creator: { full_name: 'Doreen Namutebi' } },
  { id: 'py11', user_id: 'm7', kind: 'bonus', amount: 72000, currency: 'UGX', points: 1440, status: 'paid', due_date: null, reference: 'MM-47911', paid_at: daysAgo(11),
    invitation: { post_url: null, campaign: { name: 'First steps, fresh skin' } }, creator: { full_name: 'Faith Nalwoga' } },
];
export const DEMO_MOMO = {
  m1: { momo_network: 'MTN', momo_number: '0772123456', momo_name: 'Grace Namugga' },
  m3: { momo_network: 'Airtel', momo_number: '0701234567', momo_name: 'Esther Nakato' },
  m7: { momo_network: 'MTN', momo_number: '0782456123', momo_name: 'Faith Nalwoga' },
  m8: { momo_network: 'Airtel', momo_number: '0753987654', momo_name: 'Patience Akello' },
  m9: { momo_network: 'Airtel', momo_number: '0704556677', momo_name: 'Doreen Namutebi' },
  m11: { momo_network: 'M-Pesa', momo_number: '0722334455', momo_name: 'Lilian Kemunto' },
  m12: { momo_network: 'M-Pesa', momo_number: '0711998877', momo_name: 'Purity Njeri' },
};
