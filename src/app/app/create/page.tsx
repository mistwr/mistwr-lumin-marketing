'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, Button, Card, Field, Input, PageHead, Select, Tabs, Textarea, uploadFile, useAction, useFetch } from '@/components/ui';
import { LANGUAGES } from '@/lib/types';

type T = 'image' | 'carousel' | 'video' | 'email' | 'blog';
type Ref = { id: string; name: string; niche: string; format: string; angle: string | null; blueprint: string; image_url: string | null; source: string; kind: string; score: number };

const METHODS: Record<T, { value: string; label: string; hint: string }[]> = {
  image: [
    { value: 'clone', label: 'Clone', hint: 'Escolhe uma referência (formato vencedor, upload ou anúncio de concorrente) e recria-a com a tua marca.' },
    { value: 'create', label: 'Criar', hint: 'Descreve a ideia e a IA cria vários conceitos.' },
    { value: 'url', label: 'URL → imagem', hint: 'Cola um link (produto, artigo, promoção) e transforma-o em posts.' },
  ],
  carousel: [{ value: 'create', label: 'Carrossel', hint: 'Vários slides coerentes: gancho, valor e CTA.' }],
  video: [
    { value: 'story', label: 'Anúncio multi-cena', hint: 'Várias cenas com o MESMO ator do princípio ao fim, o teu produto e logo, voz em cada cena e montagem final automática.' },
    { value: 'create', label: 'Criar', hint: 'Reel de 5-10s a partir de uma ideia, com voz.' },
    { value: 'ugc', label: 'UGC', hint: 'Pessoa "real" a falar do produto para a câmara.' },
    { value: 'image_to_video', label: 'Imagem → vídeo', hint: 'Anima uma imagem tua ou da biblioteca.' },
    { value: 'url', label: 'URL → vídeo', hint: 'Transforma uma página num reel.' },
    { value: 'clone', label: 'Clone', hint: 'Recria a estrutura de uma referência em vídeo.' },
  ],
  email: [
    { value: 'create', label: 'Criar', hint: 'Um email para uma campanha.' },
    { value: 'swipe', label: 'Swipe', hint: '4 emails diferentes (assuntos, ângulos e layouts) para escolheres.' },
    { value: 'clone', label: 'Clone', hint: 'Recria a estrutura de um email de referência (print ou template).' },
    { value: 'url', label: 'URL → email', hint: 'Transforma uma página num email.' },
  ],
  blog: [
    { value: 'create', label: 'Por keyword', hint: 'Artigo SEO completo. Sem keyword, usa a próxima da tua lista.' },
    { value: 'url', label: 'URL → artigo', hint: 'Reescreve e expande uma página.' },
  ],
};

function Create() {
  const sp = useSearchParams();
  const router = useRouter();
  const [t, setT] = useState<T>((sp.get('t') as T) || 'image');
  const [m, setM] = useState(sp.get('m') || METHODS[(sp.get('t') as T) || 'image'][0].value);
  const [f, setF] = useState<Record<string, any>>({ n: 3, aspect: 'feed', slides: 5, language: '', refId: sp.get('ref') ?? '' });
  const { data: prods } = useFetch<{ products: { id: string; name: string; image_url: string | null }[] }>('/api/brand-current?part=products');
  const { data: refs, reload: reloadRefs } = useFetch<{ refs: Ref[] }>('/api/brand-current?part=refs');
  const { data: angles } = useFetch<{ angles: { key: string; name: string }[] }>('/api/brand-current?part=angles');
  const [niche, setNiche] = useState('todos');
  const { busy, run } = useAction();
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => { if (!METHODS[t].some((x) => x.value === m)) setM(METHODS[t][0].value); }, [t, m]);

  const refKind = t === 'email' ? 'email' : 'image';
  const refList = useMemo(() => (refs?.refs ?? []).filter((r) => (refKind === 'email' ? r.format === 'email' : r.format !== 'email' && r.format !== 'blog')).filter((r) => niche === 'todos' || r.niche === niche || r.source !== 'library'), [refs, refKind, niche]);
  const niches = useMemo(() => ['todos', ...new Set((refs?.refs ?? []).map((r) => r.niche))], [refs]);
  const needsRef = m === 'clone';
  const method = METHODS[t].find((x) => x.value === m);

  const uploadRef = async (file: File) => {
    const url = await uploadFile(file);
    const r = await api<Ref>('/api/refs', { body: { image_url: url, name: file.name.replace(/\.\w+$/, ''), format: t === 'email' ? 'email' : f.aspect } });
    await reloadRefs();
    set('refId', r.id);
  };

  const submit = () => run(async () => {
    const body: Record<string, unknown> = { type: t === 'video' && m === 'story' ? 'story' : t, method: m, ...f, language: f.language || undefined };
    if (t === 'video' && m === 'image_to_video' && !f.imageUrl) throw new Error('Carrega a imagem a animar');
    if (needsRef && !f.refId && !(t === 'email' && f.screenshotUrl)) throw new Error('Escolhe uma referência');
    if ((m === 'url') && !f.sourceUrl) throw new Error('Cola o link');
    await api('/api/create', { body });
  }, 'A criar! Os resultados aparecem no Swipe e na Biblioteca.').then((ok) => ok !== undefined && router.push(t === 'email' || t === 'blog' ? '/app/library?kind=' + t : '/app/swipe'));

  return (
    <div className="space-y-5">
      <PageHead title="Criar" sub="Tudo sai com a tua marca: logo, cores, tom e produtos." />
      <Tabs value={t} onChange={(v) => setT(v)} items={[{ value: 'image', label: 'Imagem' }, { value: 'carousel', label: 'Carrossel' }, { value: 'video', label: 'Vídeo' }, { value: 'email', label: 'Email' }, { value: 'blog', label: 'Blog' }]} />
      {METHODS[t].length > 1 && <Tabs value={m} onChange={setM} items={METHODS[t].map((x) => ({ value: x.value, label: x.label }))} />}
      <p className="text-sm text-mute">{method?.hint}</p>

      <div className="grid md:grid-cols-[1fr_340px] gap-4">
        <div className="space-y-4">
          {needsRef && (
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="display">Referência</div>
                <div className="flex gap-2 items-center">
                  <select value={niche} onChange={(e) => setNiche(e.target.value)} className="rounded-lg bg-ink border border-line px-2 py-1 text-xs">{niches.map((n) => <option key={n}>{n}</option>)}</select>
                  <label className="text-xs text-lumin cursor-pointer">+ carregar<input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && uploadRef(e.target.files[0])} /></label>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[420px] overflow-y-auto pr-1">
                {refList.map((r) => (
                  <button key={r.id} onClick={() => set('refId', r.id)} className={`text-left rounded-xl border p-2 ${f.refId === r.id ? 'border-lumin bg-lumin/10' : 'border-line'}`}>
                    {r.image_url ? <img src={r.image_url} className="aspect-square w-full object-cover rounded-lg mb-2" alt="" /> : <div className="aspect-[4/3] rounded-lg mb-2 bg-ink border border-line p-2 text-[10px] text-mute overflow-hidden">{r.blueprint}</div>}
                    <div className="text-xs font-medium">{r.name}</div>
                    <div className="text-[10px] text-mute font-mono">{r.source === 'competitor' ? 'concorrente' : r.niche} · {r.format}</div>
                  </button>
                ))}
              </div>
              {t === 'email' && (
                <label className="block text-xs text-lumin cursor-pointer">ou carregar print de um email<input type="file" accept="image/*" hidden onChange={async (e) => { const fl = e.target.files?.[0]; if (fl) set('screenshotUrl', await uploadFile(fl)); }} /> {f.screenshotUrl && '✓'}</label>
              )}
            </Card>
          )}

          <Card className="space-y-4">
            {(m === 'url') && <Field label="Link"><Input value={f.sourceUrl ?? ''} onChange={(e) => set('sourceUrl', e.target.value)} placeholder="https://…" /></Field>}
            {t === 'blog' && m === 'create' && <Field label="Keyword (opcional)"><Input value={f.keyword ?? ''} onChange={(e) => set('keyword', e.target.value)} placeholder="ex.: melhor tarifário fibra porto" /></Field>}
            {t === 'carousel' && <Field label="Tema do carrossel"><Input value={f.topic ?? ''} onChange={(e) => set('topic', e.target.value)} placeholder="ex.: 5 erros ao escolher um ginásio" /></Field>}
            {t === 'video' && m === 'image_to_video' && (
              <Field label="Imagem a animar">
                <label className="block rounded-xl border border-dashed border-line p-4 text-center text-sm text-mute cursor-pointer">
                  {f.imageUrl ? <img src={f.imageUrl} className="max-h-40 mx-auto rounded-lg" alt="" /> : 'Carregar imagem'}
                  <input type="file" accept="image/*" hidden onChange={async (e) => { const fl = e.target.files?.[0]; if (fl) set('imageUrl', await uploadFile(fl)); }} />
                </label>
              </Field>
            )}
            {t === 'video' && (m === 'ugc' || m === 'story') && <Field label="Ator" hint="Quem aparece e fala. A cara fica igual em todas as cenas."><Input value={f.actor ?? ''} onChange={(e) => set('actor', e.target.value)} placeholder="ex.: mulher 30 anos, cabelo castanho, camisola verde" /></Field>}
            <Field label={t === 'email' || t === 'blog' ? 'Tema / campanha' : 'Ideia ou instruções (opcional)'}>
              <Textarea value={f.note ?? ''} onChange={(e) => set('note', e.target.value)} placeholder={t === 'email' ? 'ex.: Black Friday, -20% em tudo até domingo' : 'ex.: tom divertido, foco no preço, para o Natal'} />
            </Field>
          </Card>
        </div>

        <Card className="space-y-4 h-fit md:sticky md:top-6">
          {t !== 'blog' && (
            <Field label="Produto">
              <Select value={f.productId ?? ''} onChange={(e) => set('productId', e.target.value || null)} options={[{ value: '', label: 'Marca em geral' }, ...(prods?.products ?? []).map((p) => ({ value: p.id, label: p.name + (p.image_url ? ' 📷' : '') }))]} />
            </Field>
          )}
          {(t === 'image' || t === 'carousel') && (
            <Field label="Formato">
              <Select value={f.aspect} onChange={(e) => set('aspect', e.target.value)} options={[{ value: 'feed', label: 'Feed 4:5' }, { value: 'square', label: 'Quadrado 1:1' }, { value: 'story', label: 'Story/Reel 9:16' }, { value: 'landscape', label: 'Horizontal 16:9' }]} />
            </Field>
          )}
          {t === 'image' && <Field label="Quantos criativos"><Input type="number" min={1} max={8} value={f.n} onChange={(e) => set('n', Number(e.target.value))} /></Field>}
          {t === 'carousel' && <Field label="Slides"><Input type="number" min={3} max={10} value={f.slides} onChange={(e) => set('slides', Number(e.target.value))} /></Field>}
          {t === 'image' && m !== 'clone' && (
            <Field label="Ângulo">
              <Select value={f.angle ?? ''} onChange={(e) => set('angle', e.target.value || null)} options={[{ value: '', label: 'Variar automaticamente' }, ...(angles?.angles ?? []).map((a) => ({ value: a.name, label: a.name }))]} />
            </Field>
          )}
          {t === 'email' && m !== 'swipe' && (
            <div className="grid grid-cols-2 gap-2">
              <Select value={f.layout ?? ''} onChange={(e) => set('layout', e.target.value || undefined)} options={[{ value: '', label: 'Layout auto' }, ...['hero', 'editorial', 'founder', 'grid', 'minimal', 'announcement'].map((v) => ({ value: v, label: v }))]} />
              <Select value={f.theme ?? ''} onChange={(e) => set('theme', e.target.value || undefined)} options={[{ value: '', label: 'Tema auto' }, ...['light', 'dark', 'brand'].map((v) => ({ value: v, label: v }))]} />
            </div>
          )}
          {t === 'video' && (
            <Field label="Motor" hint="Wan 2.2 é o predefinido. Os motores com som geram a voz no próprio vídeo.">
              <Select value={f.engine ?? ''} onChange={(e) => set('engine', e.target.value || null)} options={[
                { value: '', label: 'Wan 2.2 (open source)' },
                { value: 'ltx', label: 'LTX-2.3 Fast · som · 1080p' },
                { value: 'grok', label: 'Grok Imagine · som · barato' },
                { value: 'kling-std', label: 'Kling 3.0 Standard · som' },
                { value: 'kling-pro', label: 'Kling 3.0 Pro · som · topo' },
                { value: 'veo', label: 'Veo 3.1 Fast · som · 8s' },
              ]} />
            </Field>
          )}
          {t === 'video' && m === 'story' && <Field label="Cenas"><Input type="number" min={2} max={8} value={f.scenes ?? 4} onChange={(e) => set('scenes', Number(e.target.value))} /></Field>}
          {t === 'video' && (
            <Field label="Voz" hint="Só conta nos motores sem som nativo (Wan). ElevenLabs fala pt-PT.">
              <Select value={f.voice ?? ''} onChange={(e) => set('voice', e.target.value || null)} options={[
                { value: '', label: 'Automática' },
                ...['Aria', 'Sarah', 'Laura', 'Charlotte', 'Alice', 'Matilda', 'Jessica', 'Lily'].map((v) => ({ value: v, label: `${v} · ElevenLabs (feminina)` })),
                ...['Roger', 'Charlie', 'George', 'Callum', 'Liam', 'Will', 'Eric', 'Chris', 'Brian', 'Daniel', 'Bill', 'River'].map((v) => ({ value: v, label: `${v} · ElevenLabs (masculina)` })),
                ...['alloy', 'nova', 'shimmer', 'onyx', 'echo'].map((v) => ({ value: v, label: `${v} · OpenAI` })),
              ]} />
            </Field>
          )}
          {t === 'video' && <Field label={m === 'story' ? 'Duração de cada cena' : 'Duração'}><Select value={String(f.seconds ?? 5)} onChange={(e) => set('seconds', Number(e.target.value))} options={[{ value: '5', label: '5 segundos' }, { value: '8', label: '8 segundos' }, { value: '10', label: '10 segundos' }]} /></Field>}
          {t === 'blog' && <Field label="Palavras"><Input type="number" min={500} max={3000} step={100} value={f.words ?? 1200} onChange={(e) => set('words', Number(e.target.value))} /></Field>}
          <Field label="Língua">
            <Select value={f.language} onChange={(e) => set('language', e.target.value)} options={[{ value: '', label: 'Língua da marca' }, ...LANGUAGES.map((l) => ({ value: l.code, label: l.name }))]} />
          </Field>
          <Button className="w-full" busy={busy} onClick={submit}>Criar</Button>
        </Card>
      </div>
    </div>
  );
}

export default function Page() { return <Suspense><Create /></Suspense>; }
