// The ideas that are always good to have at hand: looking at the project as whoever uses it would. They only look and
// tell you what they found, so they are a safe first task to give.
import { t } from '../../public/i18n.js';
import { filesOf } from '../explore.js';

const SCREEN = /\.(html|[jt]sx|vue|svelte|astro|css|scss)$/i;
const DEV = [
  { id: 'try', role: 'qa', weight: 30 }, { id: 'words', role: 'frontend', weight: 29, screen: true }, { id: 'explain', role: 'backend', weight: 28 },
  { id: 'small', role: 'frontend', weight: 24, screen: true }, { id: 'breaks', role: 'qa', weight: 23 }, { id: 'slow', role: 'backend', weight: 22 },
];
const OTHERS = { marketing: [{ id: 'posts', weight: 30 }, { id: 'voice', weight: 25 }], research: [{ id: 'trends', weight: 30 }, { id: 'rivals', weight: 25 }] };

/**
 * @param projects  (office) => the projects registered there: [{ id, name, path }]
 * @param kindOf    (office) => what the office does: 'dev' | 'marketing' | 'research'
 */
export const everydayIdeas = ({ projects, kindOf = () => 'dev', texts = filesOf }) => ({ office }) => {
  const kind = kindOf(office), list = projects(office);
  return list.flatMap((p) => {
    const screens = kind === 'dev' && texts(p.path).some((f) => SCREEN.test(f.rel));
    return (OTHERS[kind] || DEV.filter((x) => !x.screen || screens)).map((x) => {
      const say = (k) => t(`ideas.everyday.${x.id}.${k}`, { name: p.name });
      return { id: `${x.id}:${p.id}`, role: x.role || null, title: say('title'), why: say('why'), check: true, project: { id: p.id, name: p.name }, weight: x.weight, action: { type: 'order', text: `${say('text')}\n\n${t('ideas.onlyLook')}`, target: p.id } };
    });
  });
};
