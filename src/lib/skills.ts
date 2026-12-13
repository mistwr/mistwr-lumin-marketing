import { SKILLS } from './skills.generated';

export type SkillName = keyof typeof SKILLS | (string & {});

/** Lista para o painel / chat. */
export const listSkills = () => Object.entries(SKILLS).map(([name, s]) => ({ name, description: s.description }));

/**
 * Junta o conhecimento das skills ao prompt de sistema.
 * A skill "lumin-pt" entra sempre que a língua for português.
 */
export function withSkills(system: string, skills: SkillName[] = [], opts: { lang?: string; budget?: number } = {}) {
  const names = [...new Set([...(opts.lang?.startsWith('pt') !== false ? ['lumin-pt'] : []), ...skills])].filter((n) => SKILLS[n]);
  if (!names.length) return system;
  let budget = opts.budget ?? 30000;
  const parts: string[] = [];
  for (const n of names) {
    const body = SKILLS[n].body.slice(0, Math.max(0, budget));
    if (!body) break;
    budget -= body.length;
    parts.push(`<skill name="${n}">\n${body}\n</skill>`);
  }
  return `${system}\n\nUsa o conhecimento destas skills de marketing (são o teu método de trabalho; segue-as, mas responde sempre no formato pedido):\n${parts.join('\n\n')}`;
}
