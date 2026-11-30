import { db } from '../supabase/admin';
import { publishFacebook, publishInstagram } from './meta';
import { publishLinkedIn, publishTikTok } from './others';
import { publishBlog } from '../gen/blog';
import type { Asset, Channel } from '../types';

/** Publica uma entrada do calendário no canal certo. */
export async function publishSlot(calendarId: string) {
  const { data: slot } = await db().from('calendar').select('*, assets(*), channels(*)').eq('id', calendarId).single();
  if (!slot) throw new Error('Agendamento não existe');
  const asset = slot.assets as Asset;
  const ch = slot.channels as Channel | null;
  if (!ch) throw new Error('Sem canal ligado para este agendamento');
  if (asset.status !== 'ready') throw new Error('O conteúdo ainda não está pronto');
  await db().from('calendar').update({ status: 'publishing' }).eq('id', calendarId);

  const caption = [asset.caption, asset.hashtags?.join(' ')].filter(Boolean).join('\n\n');
  const base = { kind: asset.kind, media: asset.media ?? [], caption };
  let res: { id: string; url: string | null };
  switch (ch.provider) {
    case 'instagram': res = await publishInstagram(ch.account_id, ch.token_enc!, { ...base, story: asset.aspect === 'story' && asset.kind === 'image' }); break;
    case 'facebook': res = await publishFacebook(ch.account_id, ch.token_enc!, base); break;
    case 'linkedin': res = await publishLinkedIn(ch, base); break;
    case 'tiktok': res = await publishTikTok(ch, { ...base, title: asset.title ?? '' }); break;
    case 'wordpress':
    case 'webhook': res = await publishBlog(asset.id, ch.id); break;
    default: throw new Error(`Canal ${ch.provider} não publica conteúdo`);
  }
  await db().from('calendar').update({ status: 'published', external_id: res.id, permalink: res.url, error: null }).eq('id', calendarId);
  return res;
}

/** Que canais aceitam este tipo de conteúdo. */
export function channelFits(provider: string, kind: string) {
  if (kind === 'blog') return provider === 'wordpress' || provider === 'webhook';
  if (kind === 'email') return false;
  if (provider === 'tiktok') return kind === 'video' || kind === 'image' || kind === 'carousel';
  return ['instagram', 'facebook', 'linkedin'].includes(provider);
}
