import { db } from '../supabase/admin';
import { decrypt, encrypt } from '../crypto';
import type { Channel } from '../types';

// ───────────── LinkedIn ─────────────
const LI_VERSION = process.env.LINKEDIN_VERSION || '202511';
const liHeaders = (token: string) => ({ authorization: `Bearer ${token}`, 'LinkedIn-Version': LI_VERSION, 'X-Restli-Protocol-Version': '2.0.0', 'content-type': 'application/json' });

export function linkedinAuthUrl(state: string, redirect: string) {
  const u = new URL('https://www.linkedin.com/oauth/v2/authorization');
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', process.env.LINKEDIN_CLIENT_ID!);
  u.searchParams.set('redirect_uri', redirect);
  u.searchParams.set('state', state);
  u.searchParams.set('scope', process.env.LINKEDIN_SCOPES || 'openid profile email w_member_social');
  return u.toString();
}

export async function linkedinConnect(brandId: string, code: string, redirect: string) {
  const r = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: process.env.LINKEDIN_CLIENT_ID!, client_secret: process.env.LINKEDIN_CLIENT_SECRET! }),
  });
  const t = await r.json();
  if (!r.ok) throw new Error('LinkedIn: ' + JSON.stringify(t));
  const me = await (await fetch('https://api.linkedin.com/v2/userinfo', { headers: { authorization: `Bearer ${t.access_token}` } })).json();
  await db().from('channels').upsert({
    brand_id: brandId, provider: 'linkedin', account_id: `urn:li:person:${me.sub}`, name: me.name, token_enc: encrypt(t.access_token),
    refresh_enc: t.refresh_token ? encrypt(t.refresh_token) : null, expires_at: new Date(Date.now() + (t.expires_in ?? 5184000) * 1000).toISOString(), meta: { picture: me.picture },
  }, { onConflict: 'brand_id,provider,account_id' });
}

async function liUploadImage(token: string, owner: string, url: string) {
  const init = await fetch('https://api.linkedin.com/rest/images?action=initializeUpload', { method: 'POST', headers: liHeaders(token), body: JSON.stringify({ initializeUploadRequest: { owner } }) });
  const j = await init.json();
  if (!init.ok) throw new Error('LinkedIn upload: ' + JSON.stringify(j));
  const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
  const put = await fetch(j.value.uploadUrl, { method: 'PUT', headers: { authorization: `Bearer ${token}` }, body: bytes });
  if (!put.ok) throw new Error('LinkedIn PUT ' + put.status);
  return j.value.image as string;
}

async function liUploadVideo(token: string, owner: string, url: string) {
  const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
  const init = await fetch('https://api.linkedin.com/rest/videos?action=initializeUpload', { method: 'POST', headers: liHeaders(token), body: JSON.stringify({ initializeUploadRequest: { owner, fileSizeBytes: bytes.length, uploadCaptions: false, uploadThumbnail: false } }) });
  const j = await init.json();
  if (!init.ok) throw new Error('LinkedIn vídeo: ' + JSON.stringify(j));
  const etags: string[] = [];
  for (const ins of j.value.uploadInstructions) {
    const part = bytes.subarray(ins.firstByte, ins.lastByte + 1);
    const put = await fetch(ins.uploadUrl, { method: 'PUT', body: part });
    etags.push(put.headers.get('etag') ?? '');
  }
  await fetch('https://api.linkedin.com/rest/videos?action=finalizeUpload', { method: 'POST', headers: liHeaders(token), body: JSON.stringify({ finalizeUploadRequest: { video: j.value.video, uploadToken: j.value.uploadToken ?? '', uploadedPartIds: etags } }) });
  return j.value.video as string;
}

export async function publishLinkedIn(ch: Channel, opts: { kind: string; media: string[]; caption: string }) {
  const token = decrypt(ch.token_enc);
  const author = ch.account_id;
  let content: Record<string, unknown> | undefined;
  if (opts.kind === 'video' && opts.media[0]) content = { media: { id: await liUploadVideo(token, author, opts.media[0]) } };
  else if (opts.media.length > 1) content = { multiImage: { images: await Promise.all(opts.media.slice(0, 9).map(async (m) => ({ id: await liUploadImage(token, author, m) }))) } };
  else if (opts.media[0]) content = { media: { id: await liUploadImage(token, author, opts.media[0]) } };
  const r = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST', headers: liHeaders(token),
    body: JSON.stringify({ author, commentary: opts.caption.replace(/([(){}\[\]<>@|~_*])/g, '\\$1'), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, content, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false }),
  });
  if (!r.ok) throw new Error('LinkedIn: ' + (await r.text()).slice(0, 300));
  const id = r.headers.get('x-restli-id') ?? '';
  return { id, url: id ? `https://www.linkedin.com/feed/update/${id}` : null };
}

// ───────────── TikTok ─────────────
export function tiktokAuthUrl(state: string, redirect: string) {
  const u = new URL('https://www.tiktok.com/v2/auth/authorize/');
  u.searchParams.set('client_key', process.env.TIKTOK_CLIENT_KEY!);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'user.info.basic,video.publish,video.upload');
  u.searchParams.set('redirect_uri', redirect);
  u.searchParams.set('state', state);
  return u.toString();
}

async function tiktokToken(body: Record<string, string>) {
  const r = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_KEY!, client_secret: process.env.TIKTOK_CLIENT_SECRET!, ...body }),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error('TikTok: ' + JSON.stringify(j));
  return j;
}

export async function tiktokConnect(brandId: string, code: string, redirect: string) {
  const t = await tiktokToken({ code, grant_type: 'authorization_code', redirect_uri: redirect });
  const info = await (await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url', { headers: { authorization: `Bearer ${t.access_token}` } })).json();
  await db().from('channels').upsert({
    brand_id: brandId, provider: 'tiktok', account_id: t.open_id, name: info?.data?.user?.display_name ?? 'TikTok',
    token_enc: encrypt(t.access_token), refresh_enc: encrypt(t.refresh_token), expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(), meta: { avatar: info?.data?.user?.avatar_url },
  }, { onConflict: 'brand_id,provider,account_id' });
}

async function tiktokAccess(ch: Channel) {
  if (ch.expires_at && new Date(ch.expires_at).getTime() > Date.now() + 120000) return decrypt(ch.token_enc);
  const t = await tiktokToken({ grant_type: 'refresh_token', refresh_token: decrypt(ch.refresh_enc) });
  await db().from('channels').update({ token_enc: encrypt(t.access_token), refresh_enc: encrypt(t.refresh_token), expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString() }).eq('id', ch.id);
  return t.access_token as string;
}

export async function publishTikTok(ch: Channel, opts: { kind: string; media: string[]; caption: string; title?: string }) {
  const token = await tiktokAccess(ch);
  // Apps não auditadas pela TikTok só podem publicar em privado (SELF_ONLY).
  const privacy = process.env.TIKTOK_PRIVACY || 'SELF_ONLY';
  const h = { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' };
  let r: Response;
  if (opts.kind === 'video') {
    r = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
      method: 'POST', headers: h,
      body: JSON.stringify({ post_info: { title: opts.caption.slice(0, 2200), privacy_level: privacy, disable_comment: false, disable_duet: false, disable_stitch: false }, source_info: { source: 'PULL_FROM_URL', video_url: opts.media[0] } }),
    });
  } else {
    r = await fetch('https://open.tiktokapis.com/v2/post/publish/content/init/', {
      method: 'POST', headers: h,
      body: JSON.stringify({ post_info: { title: (opts.title ?? '').slice(0, 90), description: opts.caption.slice(0, 4000), privacy_level: privacy, disable_comment: false, auto_add_music: true }, source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: opts.media.slice(0, 35) }, post_mode: 'DIRECT_POST', media_type: 'PHOTO' }),
    });
  }
  const j = await r.json();
  if (!r.ok || (j.error && j.error.code !== 'ok')) throw new Error('TikTok: ' + JSON.stringify(j.error ?? j));
  return { id: j.data?.publish_id as string, url: null };
}
