// Sample mode is on for `npm run dev` and for the private Netlify test copy (built with
// NEXT_PUBLIC_SM_PREVIEW=1), and off in the live build.
//
// Write the test out in full where it is used, e.g.
//   if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo) {
//     const d = await import('@/demo/…');
//   }
// Next replaces both values at build time, so in the live build that branch — and the
// sample data file it imports — is left out entirely. A constant imported from another
// file is NOT replaced by Turbopack (checked 15 Dec 2026): the sample file then ships.
export {};
