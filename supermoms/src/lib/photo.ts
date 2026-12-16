import { getSupabase } from './supabase';

// Profile photos, the same rules as lumio-sidebar.js on normal Lumio pages:
// cut square, shrunk to 512px, stored in avatars/<user id>/ and saved on the
// profile (see supabase/profile_photos.sql). Without an upload, the photo of
// her connected TikTok (then Instagram) account is used, then initials.

const AVATAR_PX = 512;

/** Her own upload first, then the TikTok photo, then any other account photo. */
export function pickPhoto(own: string | null | undefined, accounts: { platform: string; avatar_url: string | null }[]): string | null {
  const withPhoto = accounts.filter((a) => a.avatar_url);
  return own || withPhoto.find((a) => a.platform === 'tiktok')?.avatar_url || withPhoto[0]?.avatar_url || null;
}

async function shrinkPhoto(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(AVATAR_PX, side);
  canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that photo'))), 'image/jpeg', 0.85));
}

/** Removes every photo in her folder except `keep`. */
async function clearOldPhotos(userId: string, keep: string | null) {
  const sb = getSupabase();
  const { data } = await sb.storage.from('avatars').list(userId);
  const old = (data ?? []).map((f) => `${userId}/${f.name}`).filter((p) => p !== keep);
  if (old.length) await sb.storage.from('avatars').remove(old);
}

/** Uploads a new photo and saves it on her profile. Returns its address. */
export async function uploadPhoto(userId: string, file: File): Promise<string> {
  const sb = getSupabase();
  const blob = await shrinkPhoto(file);
  const path = `${userId}/${Date.now()}.jpg`;
  const up = await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg' });
  if (up.error) throw up.error;
  const url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
  const { error } = await sb.from('profiles').update({ avatar_url: url }).eq('id', userId);
  if (error) throw error;
  await clearOldPhotos(userId, path);
  return url;
}

/** Takes her uploaded photo off (back to the account photo or initials). */
export async function removePhoto(userId: string): Promise<void> {
  const { error } = await getSupabase().from('profiles').update({ avatar_url: null }).eq('id', userId);
  if (error) throw error;
  await clearOldPhotos(userId, null);
}
