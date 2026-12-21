// Sample data for the Draft review page. Loaded only in sample mode (see src/lib/sample.ts).

export const DEMO_CAMPAIGN = {
  name: 'Wipe-time routine', product: 'Aiwibi water wipes', hashtag: '#AiwibiSuperMom', tier: 'short' as const, post_deadline: '2026-12-16',
  brief: 'Show a quick, gentle wipe-time moment with your baby. Film at home in natural light and talk in your own words.',
  dos: ['Show the pack clearly in the first 3 seconds', 'Film in natural light', 'Say the hashtag out loud'],
  donts: ['No other wipe brands in the video', 'No music with copyright'],
};
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
export const DEMO_PENDING = [
  { id: 'pd1', version: 2, link: null, video_path: 'demo/pi1/bath-time.mp4', note: 'Pack is now at the start, and I said the hashtag.', submitted_at: hoursAgo(3),
    invitation: { id: 'pi1', campaign: { ...DEMO_CAMPAIGN, name: 'Bath-time calm' }, creator: { full_name: 'Esther Nakato', country: 'uganda' } } },
  { id: 'pd2', version: 1, link: 'https://drive.google.com/file/d/demo-b/view', note: null, submitted_at: hoursAgo(30),
    invitation: { id: 'pi2', campaign: DEMO_CAMPAIGN, creator: { full_name: 'Brenda Atim', country: 'uganda' } } },
  { id: 'pd3', version: 1, link: 'https://www.instagram.com/reel/demo/', note: 'Filmed outside', submitted_at: hoursAgo(5),
    invitation: { id: 'pi3', campaign: { ...DEMO_CAMPAIGN, name: 'Sun-safe day out', product: 'Aiwibi baby sunscreen' }, creator: { full_name: 'Lilian Kemunto', country: 'kenya' } } },
  { id: 'pd4', version: 1, link: 'https://drive.google.com/file/d/demo-c/view', note: 'My daughter loves the smell!', submitted_at: hoursAgo(26),
    invitation: { id: 'pi4', campaign: { ...DEMO_CAMPAIGN, name: 'Papaya fresh', product: 'Aiwibi papaya wipes', tier: 'long' as const, hashtag: '#AiwibiPapaya' }, creator: { full_name: 'Faith Nalwoga', country: 'uganda' } } },
  { id: 'pd5', version: 3, link: 'https://drive.google.com/file/d/demo-d/view', note: 'Re-filmed in daylight like you asked.', submitted_at: hoursAgo(9),
    invitation: { id: 'pi5', campaign: { ...DEMO_CAMPAIGN, name: 'Nappy change in 20 seconds' }, creator: { full_name: 'Patience Akello', country: 'uganda' } } },
  { id: 'pd6', version: 1, link: 'https://www.tiktok.com/@demo/video/1', note: null, submitted_at: hoursAgo(14),
    invitation: { id: 'pi6', campaign: { ...DEMO_CAMPAIGN, name: 'Sun-safe day out', product: 'Aiwibi baby sunscreen' }, creator: { full_name: 'Purity Njeri', country: 'kenya' } } },
  { id: 'pd7', version: 1, link: 'https://drive.google.com/file/d/demo-e/view', note: 'First time filming with my twins!', submitted_at: hoursAgo(1),
    invitation: { id: 'pi7', is_test: true, campaign: { ...DEMO_CAMPAIGN, name: 'Bath-time calm' }, creator: { full_name: 'Doreen Namutebi', country: 'uganda' } } },
];
export const DEMO_HISTORY = {
  pi1: [{ id: 'old1', invitation_id: 'pi1', version: 1, link: '#', note: null, submitted_at: hoursAgo(50), decision: 'changes',
    feedback: 'Nice energy! Two small fixes.', change_items: ['Show the pack in the first 3 seconds', 'Say #AiwibiSuperMom out loud'], reviewed_at: hoursAgo(40) }],
  pi5: [
    { id: 'old2', invitation_id: 'pi5', version: 2, link: '#', note: 'Fixed the pack', submitted_at: hoursAgo(40), decision: 'changes',
      feedback: 'Almost there.', change_items: ['The room is too dark: film near a window'], reviewed_at: hoursAgo(30) },
    { id: 'old3', invitation_id: 'pi5', version: 1, link: '#', note: null, submitted_at: hoursAgo(80), decision: 'changes',
      feedback: 'Good start.', change_items: ['Show the pack in the first 3 seconds', 'Keep it under 30 seconds'], reviewed_at: hoursAgo(70) },
  ],
};
