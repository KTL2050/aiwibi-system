// What the current screen tells Ask Lumio (the floating chat), and how the
// admin campaign form receives "Use this" text back from it.
//
// Pages call setAskLumioContext() when they open (and when the form changes);
// the chat reads it when a question is sent. The campaign form registers
// onAskLumioUse() so the chat's buttons can fill its Brief / Do's / Don'ts.

export interface CampaignDraft {
  name: string; product: string; brief: string; dos: string; donts: string;
  country: string; brand: string; platform: string;
}

export type AskLumioContext =
  | { page: 'campaign_form'; campaign: CampaignDraft }
  | { page: 'brief'; invitationId: string }
  | { page: 'other' };

export type UseField = 'brief' | 'dos' | 'donts';

let current: AskLumioContext = { page: 'other' };
let fillHandler: ((field: UseField, text: string) => void) | null = null;

export function setAskLumioContext(ctx: AskLumioContext) { current = ctx; }
export function getAskLumioContext() { return current; }

/** The campaign form registers this; returns the clean-up to call when it closes. */
export function onAskLumioUse(fn: (field: UseField, text: string) => void) {
  fillHandler = fn;
  return () => { if (fillHandler === fn) fillHandler = null; current = { page: 'other' }; };
}
export function canUse() { return !!fillHandler; }
export function applyUseText(field: UseField, text: string) { fillHandler?.(field, text); }
