// Draft videos a Super Mom uploads from her gallery.
// They live in the private "sm-drafts" storage folder at <her id>/<invitation id>/<file>
// and are kept only until the draft is reviewed (see supabase/sm_draft_videos.sql).
import { getSupabase } from './supabase';

export const DRAFT_BUCKET = 'sm-drafts';
/** The free Supabase plan accepts at most 50 MB per file. */
export const MAX_DRAFT_BYTES = 50 * 1024 * 1024;
export const DRAFT_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'video/x-m4v'];

export const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/** What's wrong with a picked file, or null if it can be sent. */
export function checkDraftFile(file: File): string | null {
  const type = file.type || guessType(file.name);
  if (!type.startsWith('video/')) return 'Please choose a video.';
  if (!DRAFT_VIDEO_TYPES.includes(type)) return 'This video format isn\u2019t supported. Please choose an MP4 or MOV video.';
  if (file.size > MAX_DRAFT_BYTES) {
    return `This video is ${megabytes(file.size)}. The most you can upload is 50 MB, so trim it shorter or paste a Google Drive link instead.`;
  }
  return null;
}

function guessType(name: string) {
  const ext = name.split('.').pop()?.toLowerCase();
  return ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : ext === '3gp' ? 'video/3gpp' : ext === 'm4v' ? 'video/x-m4v' : ext === 'mp4' ? 'video/mp4' : '';
}

/**
 * Uploads her video with a progress callback (0–1) and returns its storage path.
 * Uses the Storage REST endpoint directly because supabase-js has no upload progress.
 */
export async function uploadDraftVideo(
  file: File, userId: string, invitationId: string, onProgress: (share: number) => void, signal?: AbortSignal,
): Promise<string> {
  const sb = getSupabase();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw new Error('Please sign in again, then send your video.');
  const type = file.type || guessType(file.name) || 'video/mp4';
  const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'mp4';
  const path = `${userId}/${invitationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${DRAFT_BUCKET}/${path}`;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    xhr.setRequestHeader('apikey', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '');
    xhr.setRequestHeader('Content-Type', type);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { onProgress(1); resolve(); return; }
      let message = 'The upload didn\u2019t finish. Please try again.';
      try {
        const body = JSON.parse(xhr.responseText) as { message?: string; error?: string };
        const m = body.message || body.error || '';
        if (/size|too large|exceeded/i.test(m)) message = 'This video is bigger than 50 MB. Trim it shorter or paste a Google Drive link instead.';
        else if (/mime|type/i.test(m)) message = 'This video format isn\u2019t supported. Please choose an MP4 or MOV video.';
        else if (xhr.status === 403 || /row-level|policy|unauthorized/i.test(m)) message = 'You can\u2019t send a video for this campaign right now.';
      } catch { /* keep the general message */ }
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error('The connection dropped during the upload. Please try again.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(file);
  });
  return path;
}

/** A short-lived private link to play a draft video. */
export async function draftVideoUrl(path: string): Promise<string | null> {
  const { data } = await getSupabase().storage.from(DRAFT_BUCKET).createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

/**
 * Deletes reviewed drafts' video files and records it. Failures are left
 * for the nightly clean-up, so this never blocks the review or the next version.
 */
export async function removeDraftVideos(drafts: { id: string; video_path?: string | null }[]): Promise<void> {
  const withVideo = drafts.filter((d) => d.video_path);
  if (withVideo.length === 0) return;
  const sb = getSupabase();
  try {
    const { error } = await sb.storage.from(DRAFT_BUCKET).remove(withVideo.map((d) => d.video_path as string));
    if (error) return;
    await Promise.all(withVideo.map((d) => sb.rpc('sm_draft_video_removed', { p_draft: d.id })));
  } catch { /* the nightly clean-up retries */ }
}
