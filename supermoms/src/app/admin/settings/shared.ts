// Shared bits for the Settings sections.
import { getSupabase } from '@/lib/supabase';

/** Where new things are saved: one country and one brand. */
export interface Scope { country: string; brand: string }
export interface Brand { key: string; name: string }

/** A short message under a section after saving. */
export type Note = { ok: boolean; text: string } | null;

export const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : 'please try again');

const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Upload a photo to the "reward-images" bucket (rewards, tiers and idea covers all
 * use it, at the bucket root as the old Settings page did: a subfolder can trip
 * the bucket's policy). Sample mode keeps the photo on this screen only.
 */
export async function uploadImage(file: File, demo: boolean, prefix = ''): Promise<string> {
  if (!OK_TYPES.includes(file.type)) throw new Error('Use a JPG, PNG or WebP photo.');
  if (file.size > 2 * 1024 * 1024) throw new Error('That photo is over 2 MB. Pick a smaller one.');
  if (demo) return URL.createObjectURL(file);
  const sb = getSupabase();
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${prefix}${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await sb.storage.from('reward-images').upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw new Error(`Photo upload failed: ${error.message}`);
  return sb.storage.from('reward-images').getPublicUrl(path).data.publicUrl;
}

export const platformOf = (url: string) => {
  const u = url.toLowerCase();
  return u.includes('instagram.') ? 'instagram' : u.includes('tiktok.') ? 'tiktok' : 'other';
};
