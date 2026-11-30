import { speak } from './ai';
import { upload, rid } from './storage';

/*
 * Fal.ai — uma só FAL_KEY para todos os modelos (igual ao LUMIN AI Studio, mistwr/videoteste).
 * Fila: submit → status_url/response_url → poll. Síncrono (fal.run) para coisas rápidas como voz.
 */
const H = () => ({ authorization: `Key ${process.env.FAL_KEY}`, 'content-type': 'application/json' });
export type FalJob = { status_url: string; response_url: string };

export async function falSubmit(model: string, input: Record<string, unknown>): Promise<FalJob> {
  if (!process.env.FAL_KEY) throw new Error('Falta FAL_KEY');
  const r = await fetch(`https://queue.fal.run/${model}`, { method: 'POST', headers: H(), body: JSON.stringify(input) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`fal.ai ${model}: ${JSON.stringify(j.detail ?? j).slice(0, 300)}`);
  return { status_url: j.status_url, response_url: j.response_url };
}

/** URL do resultado, seja imagem, vídeo ou áudio (mesma lógica do Studio). */
export function outUrl(d: any): string | null {
  return d?.images?.[0]?.url || d?.image?.url || d?.video?.url || d?.audio?.url || d?.output?.video?.url || d?.url || null;
}

/** null = ainda a correr. Lança erro se falhou. */
export async function falPoll(job: FalJob): Promise<string | null> {
  const s = await (await fetch(job.status_url, { headers: H() })).json().catch(() => ({}));
  if (s.status === 'COMPLETED') {
    const out = await (await fetch(job.response_url, { headers: H() })).json();
    const url = outUrl(out);
    if (!url) throw new Error('fal.ai sem resultado: ' + JSON.stringify(out).slice(0, 200));
    return url;
  }
  if (s.status === 'FAILED' || s.error) throw new Error('fal.ai falhou: ' + JSON.stringify(s).slice(0, 200));
  return null;
}

/** Vários jobs de uma vez: devolve os URLs quando TODOS acabaram, senão null. */
export async function falPollAll(jobs: (FalJob | null)[], done: (string | null)[] = []) {
  const out = [...done];
  await Promise.all(jobs.map(async (j, i) => { if (!out[i] && j) out[i] = await falPoll(j); }));
  return { urls: out, ready: out.every(Boolean) && out.length === jobs.length };
}

/** Pedido síncrono (para voz e passos curtos). */
export async function falRun(model: string, input: Record<string, unknown>) {
  if (!process.env.FAL_KEY) throw new Error('Falta FAL_KEY');
  const r = await fetch(`https://fal.run/${model}`, { method: 'POST', headers: H(), body: JSON.stringify(input), signal: AbortSignal.timeout(120000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`fal.ai ${model}: ${JSON.stringify(j.detail ?? j).slice(0, 300)}`);
  const url = outUrl(j);
  if (!url) throw new Error('fal.ai sem resultado');
  return url;
}

// ───────────── Modelos partilhados com o Studio ─────────────
export const IMAGE_PRO = () => process.env.FAL_IMAGE_MODEL || 'fal-ai/nano-banana-pro';
export const IMAGE_EDIT = () => process.env.FAL_IMAGE_EDIT_MODEL || 'fal-ai/nano-banana-pro/edit'; // cara consistente entre cenas
export const TTS_11 = () => process.env.FAL_TTS_MODEL || 'fal-ai/elevenlabs/tts/multilingual-v2';
export const MERGE_AV = () => process.env.FAL_MERGE_MODEL || 'fal-ai/ffmpeg-api/merge-audio-video';
export const MERGE_VIDEOS = () => 'fal-ai/ffmpeg-api/merge-videos';
export const GROK_EDIT = 'xai/grok-imagine-video/edit-video';
export const GROK_EXTEND = 'xai/grok-imagine-video/extend-video';

/** Vozes ElevenLabs disponíveis pelo fal.ai (multilíngue, falam pt-PT). */
export const VOICES = ['Aria', 'Sarah', 'Laura', 'Charlotte', 'Alice', 'Matilda', 'Jessica', 'Lily', 'Roger', 'Charlie', 'George', 'Callum', 'River', 'Liam', 'Will', 'Eric', 'Chris', 'Brian', 'Daniel', 'Bill'];

/**
 * Texto → URL de áudio. ElevenLabs (pelo fal.ai) se a voz for uma das VOICES ou VOICE_PROVIDER=elevenlabs;
 * senão OpenAI TTS.
 */
export async function voiceUrl(text: string, brandId: string, voice?: string | null) {
  const use11 = (voice && VOICES.includes(voice)) || (process.env.VOICE_PROVIDER === 'elevenlabs' && process.env.FAL_KEY);
  if (use11) return falRun(TTS_11(), { text: text.slice(0, 2500), voice: voice && VOICES.includes(voice) ? voice : 'Aria', stability: 0.45 });
  const mp3 = await speak(text, voice && !VOICES.includes(voice) ? voice : 'alloy');
  return upload(`${brandId}/vo-${rid()}.mp3`, mp3, 'audio/mpeg');
}
