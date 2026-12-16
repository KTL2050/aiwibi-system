// Sample data for the Rewards page. Loaded only in sample mode (see src/lib/sample.ts).
import type { RewardsRaw } from '@/app/admin/rewards/page';

const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();

export function demoRewards(): RewardsRaw {
  const moms = [
    ['m1', 'Grace Namugga', 'uganda', 14], ['m2', 'Esther Nakato', 'uganda', 11], ['m3', 'Brenda Atim', 'uganda', 9],
    ['m4', 'Sarah Achieng', 'kenya', 8], ['m5', 'Ruth Nabirye', 'uganda', 7], ['m6', 'Faith Wanjiru', 'kenya', 6],
    ['m7', 'Mercy Auma', 'uganda', 4], ['m8', 'Lydia Njeri', 'kenya', 3],
  ] as const;
  return {
    moms: moms.map(([id, full_name, country], i) => ({
      id, full_name, email: `${full_name.split(' ')[0].toLowerCase()}@example.com`, country, brand: 'aiwibi',
      created_at: daysAgo(60 - i * 5), avatar_url: null, photo: null,
      member: i < 3 ? { level: 'super_mom' as const, upgraded_at: daysAgo(10), downgraded_at: null } : undefined,
      platforms: ['tiktok'],
    })),
    links: moms.flatMap(([id, , , n]) => Array.from({ length: n }, (_, k) => ({ user_id: id, video_url: `https://www.tiktok.com/@demo/video/${id}${k}` }))),
    rewards: [
      { id: 'r1', title: 'Aiwibi baby wipes, 3 packs', image_url: null, points_cost: 500, is_active: true, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(40) },
      { id: 'r2', title: 'Diaper bundle (Size 3)', image_url: null, points_cost: 1000, is_active: true, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(35) },
      { id: 'r3', title: 'Baby lotion and wash set', image_url: null, points_cost: 800, is_active: true, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(30) },
      { id: 'r4', title: 'Airtime UGX 10,000', image_url: null, points_cost: 400, is_active: false, country: 'uganda', brand: 'aiwibi', created_at: daysAgo(28) },
      { id: 'r5', title: 'Aiwibi wipes, 3 packs', image_url: null, points_cost: 500, is_active: true, country: 'kenya', brand: 'aiwibi', created_at: daysAgo(20) },
      { id: 'r6', title: 'Mama gift hamper', image_url: null, points_cost: 2500, is_active: true, country: 'kenya', brand: 'aiwibi', created_at: daysAgo(12) },
    ],
    redemptions: [
      { id: 'd1', user_id: 'm1', reward_id: 'r2', reward_title: 'Diaper bundle (Size 3)', points_cost: 1000, status: 'Processing', redeemed_at: daysAgo(1) },
      { id: 'd2', user_id: 'm4', reward_id: 'r5', reward_title: 'Aiwibi wipes, 3 packs', points_cost: 500, status: 'Processing', redeemed_at: daysAgo(2) },
      { id: 'd3', user_id: 'm2', reward_id: 'r1', reward_title: 'Aiwibi baby wipes, 3 packs', points_cost: 500, status: 'Processing', redeemed_at: daysAgo(3) },
      { id: 'd4', user_id: 'm3', reward_id: 'r3', reward_title: 'Baby lotion and wash set', points_cost: 800, status: 'Delivered', redeemed_at: daysAgo(6) },
      { id: 'd5', user_id: 'm5', reward_id: 'r1', reward_title: 'Aiwibi baby wipes, 3 packs', points_cost: 500, status: 'Delivered', redeemed_at: daysAgo(9) },
      { id: 'd6', user_id: 'm6', reward_id: 'r5', reward_title: 'Aiwibi wipes, 3 packs', points_cost: 500, status: 'Cancelled', redeemed_at: daysAgo(11) },
      { id: 'd7', user_id: 'm1', reward_id: 'r1', reward_title: 'Aiwibi baby wipes, 3 packs', points_cost: 500, status: 'Delivered', redeemed_at: daysAgo(15) },
    ],
  };
}
