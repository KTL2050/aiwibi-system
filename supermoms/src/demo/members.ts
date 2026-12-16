// Sample data for the Members page. Loaded only in sample mode (see src/lib/sample.ts).

const ago = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();
export const DEMO_CREATORS = [
  { id: 'm1', full_name: 'Grace Namugga', email: 'grace@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(200) },
  { id: 'm2', full_name: 'Sarah Achieng', email: 'sarah@example.com', country: 'kenya', brand: 'aiwibi', created_at: ago(150) },
  { id: 'm3', full_name: 'Esther Nakato', email: 'esther@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(120) },
  { id: 'm4', full_name: 'Brenda Atim', email: 'brenda@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(90) },
  { id: 'm5', full_name: 'Joan Nambi', email: 'joan@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(40) },
  { id: 'm6', full_name: 'Mercy Wanjiru', email: 'mercy@example.com', country: 'kenya', brand: 'aiwibi', created_at: ago(20) },
  { id: 'm7', full_name: 'Faith Nalwoga', email: 'faith@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(180) },
  { id: 'm8', full_name: 'Patience Akello', email: 'patience@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(165) },
  { id: 'm9', full_name: 'Doreen Namutebi', email: 'doreen@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(140) },
  { id: 'm10', full_name: 'Winnie Auma', email: 'winnie@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(60) },
  { id: 'm11', full_name: 'Lilian Kemunto', email: 'lilian@example.com', country: 'kenya', brand: 'aiwibi', created_at: ago(130) },
  { id: 'm12', full_name: 'Purity Njeri', email: 'purity@example.com', country: 'kenya', brand: 'aiwibi', created_at: ago(110) },
  { id: 'm13', full_name: 'Agnes Nabirye', email: 'agnes@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(35) },
  { id: 'm14', full_name: 'Rehema Mwende', email: 'rehema@example.com', country: 'kenya', brand: 'aiwibi', created_at: ago(28) },
  { id: 'm15', full_name: 'Shamim Nakawooya', email: 'shamim@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(100) },
  { id: 'm16', full_name: 'Christine Apio', email: 'christine@example.com', country: 'uganda', brand: 'aiwibi', created_at: ago(170) },
];
export const DEMO_MEMBERS = [
  { user_id: 'm1', level: 'super_mom', method: 'admin', upgraded_at: ago(30), downgraded_at: null, downgrade_reason: null, momo_number: '0772123456' },
  { user_id: 'm3', level: 'super_mom', method: 'admin', upgraded_at: ago(25), downgraded_at: null, downgrade_reason: null, momo_number: '0701234567' },
  { user_id: 'm4', level: 'super_mom', method: 'auto', upgraded_at: ago(10), downgraded_at: null, downgrade_reason: null, momo_number: null },
  { user_id: 'm2', level: 'basic', method: 'admin', upgraded_at: ago(60), downgraded_at: ago(8), downgrade_reason: 'Missed two post deadlines', momo_number: '0712345678' },
  { user_id: 'm7', level: 'super_mom', method: 'admin', upgraded_at: ago(45), downgraded_at: null, downgrade_reason: null, momo_number: '0782456123' },
  { user_id: 'm8', level: 'super_mom', method: 'admin', upgraded_at: ago(40), downgraded_at: null, downgrade_reason: null, momo_number: '0753987654' },
  { user_id: 'm9', level: 'super_mom', method: 'auto', upgraded_at: ago(18), downgraded_at: null, downgrade_reason: null, momo_number: '0704556677' },
  { user_id: 'm11', level: 'super_mom', method: 'admin', upgraded_at: ago(35), downgraded_at: null, downgrade_reason: null, momo_number: '0722334455' },
  { user_id: 'm12', level: 'super_mom', method: 'admin', upgraded_at: ago(22), downgraded_at: null, downgrade_reason: null, momo_number: '0711998877' },
  { user_id: 'm15', level: 'super_mom', method: 'auto', upgraded_at: ago(6), downgraded_at: null, downgrade_reason: null, momo_number: null },
  { user_id: 'm16', level: 'basic', method: 'admin', upgraded_at: ago(90), downgraded_at: ago(15), downgrade_reason: 'Posted without approval twice', momo_number: '0772001122' },
];
export const DEMO_SOCIAL = {
  m1: ['instagram'], m2: ['tiktok'], m3: ['instagram', 'tiktok'], m4: ['instagram'], m5: ['instagram'], m6: ['tiktok'],
  m7: ['instagram', 'tiktok'], m8: ['tiktok'], m9: ['instagram'], m10: ['instagram'], m11: ['instagram', 'tiktok'],
  m12: ['tiktok'], m13: [], m14: ['tiktok'], m15: ['instagram'], m16: ['instagram'],
};
export const DEMO_OPEN = { m1: 2, m3: 1, m4: 1, m7: 2, m8: 1, m9: 1, m11: 2, m12: 1, m15: 1 };
