// Sample data for the Settings page. Loaded only in sample mode (see src/lib/sample.ts).
const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();

export const demoBrands = () => [
  { key: 'aiwibi', name: 'Aiwibi', hashtag: 'Aiwibiforyou', hashtag_since: daysAgo(20), hashtag_visible: false },
  { key: 'unclebills', name: "Uncle Bill's", hashtag: null, hashtag_since: null, hashtag_visible: false },
];

export const demoTiers = (country: string, brand: string) => [
  { key: 'bronze', name: 'Bronze', min_points: 1000, reward_title: 'Wipes gift pack', image_url: null, sort_order: 1, country, brand },
  { key: 'silver', name: 'Silver', min_points: 2500, reward_title: 'Diaper bundle', image_url: null, sort_order: 2, country, brand },
  { key: 'gold', name: 'Gold', min_points: 5000, reward_title: 'Mama hamper', image_url: null, sort_order: 3, country, brand },
];

export const demoSettingsRewards = () => [
  { id: 'r1', title: 'Aiwibi baby wipes, 3 packs', image_url: null, points_cost: 500, is_active: true, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(40) },
  { id: 'r2', title: 'Diaper bundle (Size 3)', image_url: null, points_cost: 1000, is_active: true, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(35) },
  { id: 'r3', title: 'Airtime UGX 10,000', image_url: null, points_cost: 400, is_active: false, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(28) },
  { id: 'r5', title: 'Aiwibi wipes, 3 packs', image_url: null, points_cost: 500, is_active: true, country: 'kenya', brand: 'aiwibi', created_at: daysAgo(20) },
];

export const demoIdeas = () => ({
  categories: [
    { id: 'c1', name: 'Bath time', description: 'Calm bath routines in under a minute', image_url: null, is_active: true, sort_order: 1, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(30) },
    { id: 'c2', name: 'Morning routine', description: null, image_url: null, is_active: true, sort_order: 2, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(25) },
  ],
  videos: [
    { id: 'v1', category_id: 'c1', video_url: 'https://www.tiktok.com/@demo/video/7715088713109425416', title: 'Bubbles and songs', platform: 'tiktok', country: 'uganda', brand: 'aiwibi', created_at: daysAgo(20) },
    { id: 'v2', category_id: 'c1', video_url: 'https://www.instagram.com/reel/demo1/', title: null, platform: 'instagram', country: 'uganda', brand: 'aiwibi', created_at: daysAgo(18) },
  ],
});

export const demoAdmins = () => [
  { id: 'a0', full_name: 'Demo Superadmin', email: 'boss@example.com', role: 'superadmin', country: 'uganda', brand: 'aiwibi', admin_countries: null, admin_brands: null },
  { id: 'a1', full_name: 'Grace Admin', email: 'grace.admin@example.com', role: 'admin', country: 'uganda', brand: 'aiwibi', admin_countries: null, admin_brands: null },
  { id: 'a2', full_name: 'Wanjiru Admin', email: 'wanjiru@example.com', role: 'admin', country: 'kenya', brand: 'aiwibi', admin_countries: ['kenya', 'uganda'], admin_brands: ['all'] },
];
