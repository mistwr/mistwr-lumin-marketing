// Gera src/lib/skills.generated.ts a partir de skills/<nome>/SKILL.md.
// Corre sozinho antes do build (npm "prebuild"). Para adicionar uma skill: cria skills/<nome>/SKILL.md.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dir = join(root, 'skills');
const MAX = 14000; // caracteres por skill (controla o custo de tokens)

const out = {};
for (const name of readdirSync(dir).sort()) {
  const file = join(dir, name, 'SKILL.md');
  if (!existsSync(file)) continue;
  let md = readFileSync(file, 'utf8');
  const fm = md.match(/^---\n([\s\S]*?)\n---\n/);
  const description = fm?.[1].match(/^description:\s*"?(.*?)"?\s*$/m)?.[1]?.trim() ?? '';
  if (fm) md = md.slice(fm[0].length);
  // corta secções que só fazem sentido numa conversa com humano
  md = md.replace(/\n## (Related Skills|Task-Specific Questions|Questions to Ask)[\s\S]*?(?=\n## |$)/gi, '\n');
  md = md.replace(/\n{3,}/g, '\n\n').trim();
  if (md.length > MAX) md = md.slice(0, MAX) + '\n\n[…]';
  out[name] = { description, body: md };
}

const ts = `// GERADO por scripts/build-skills.mjs — não editar à mão.
// Skills: coreyhaines31/marketingskills (MIT) + skills LUMIN.
export const SKILLS: Record<string, { description: string; body: string }> = ${JSON.stringify(out, null, 0)};
`;
writeFileSync(join(root, 'src/lib/skills.generated.ts'), ts);
console.log(`skills: ${Object.keys(out).length} geradas`);
