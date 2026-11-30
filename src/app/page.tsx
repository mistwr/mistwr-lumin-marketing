import Link from 'next/link';

const STEPS = [
  ['01', 'Cola o teu site', 'A LUMIN lê o site e cria o teu Brand DNA: tom, público, cores, logo e produtos.'],
  ['02', 'Define o objetivo', 'Mais vendas, mais leads ou mais seguidores. A estratégia muda conforme o objetivo.'],
  ['03', 'Revê a auditoria', 'Vês o que falta, que canais usar e o plano do mês.'],
  ['04', 'Liga o piloto automático', 'Todas as noites chegam ideias novas. Fazes swipe no telemóvel e ele publica.'],
];
const FEATURES = [
  ['Clone de anúncios', 'Escolhe um formato vencedor ou um anúncio de um concorrente e recria-o com a tua marca.'],
  ['Posts, carrosséis e stories', 'Imagens com o teu produto real, o teu logo e as tuas cores.'],
  ['Reels e UGC', 'Vídeos curtos com voz, estilo cliente real, prontos para Reels e TikTok.'],
  ['Emails', 'Campanhas com 18 layouts, variações e envio direto.'],
  ['SEO e blog', 'Keywords reais do Google, artigos completos e publicação no teu site.'],
  ['Anúncios Meta', 'Campanhas criadas em pausa e ativadas só quando aprovas. Sugestões de orçamento.'],
  ['Concorrentes', 'Vês os anúncios ativos deles e descobres os ângulos que ninguém usa.'],
  ['Mais de 99 línguas', 'Traduz qualquer criativo, email ou artigo sem perder o design.'],
  ['Chat de marketing', '"Faz 5 posts de Natal mais divertidos": cria, agenda e aprende.'],
];

export default function Landing() {
  return (
    <div className="min-h-dvh">
      <header className="max-w-6xl mx-auto px-5 py-5 flex items-center justify-between">
        <span className="display font-bold text-lg">LUMIN <span className="text-lumin">Marketing</span></span>
        <Link href="/login" className="text-sm rounded-xl border border-line px-4 py-2 hover:border-lumin/50">Entrar</Link>
      </header>
      <section className="max-w-6xl mx-auto px-5 pt-10 pb-16 text-center">
        <p className="font-mono text-xs text-lumin tracking-widest">MARKETING EM PILOTO AUTOMÁTICO</p>
        <h1 className="display text-4xl md:text-6xl font-extrabold mt-4 leading-[1.05]">O trabalho de uma equipa<br />de marketing, <span className="text-lumin">sem a contratar</span>.</h1>
        <p className="text-mute max-w-xl mx-auto mt-5">Cola o URL do teu negócio. A LUMIN aprende a marca e planeia, cria e publica anúncios, posts, reels, emails e SEO. Tu só aprovas: cerca de 10 minutos por semana.</p>
        <form action="/login" className="mt-8 flex flex-col sm:flex-row gap-2 max-w-lg mx-auto">
          <input name="url" placeholder="oteusite.pt" className="flex-1 rounded-xl bg-panel border border-line px-4 py-3 outline-none focus:border-lumin/60" />
          <button className="rounded-xl bg-lumin text-ink font-semibold px-6 py-3">Começar grátis</button>
        </form>
      </section>
      <section className="max-w-6xl mx-auto px-5 grid md:grid-cols-4 gap-3">
        {STEPS.map(([n, t, d]) => (
          <div key={n} className="rounded-2xl bg-panel border border-line p-5"><div className="font-mono text-lumin text-sm">{n}</div><div className="display font-bold mt-2">{t}</div><p className="text-mute text-sm mt-1">{d}</p></div>
        ))}
      </section>
      <section className="max-w-6xl mx-auto px-5 py-16 grid md:grid-cols-3 gap-3">
        {FEATURES.map(([t, d]) => (
          <div key={t} className="rounded-2xl border border-line p-5"><div className="display font-bold">{t}</div><p className="text-mute text-sm mt-1">{d}</p></div>
        ))}
      </section>
      <footer className="text-center text-mute text-xs pb-10">© LUMIN AI · Porto</footer>
    </div>
  );
}
