// How you want the screen of each character (server/domain/layouts.js): the ones you changed, one of them, and a proposal
// from your words. A proposal keeps nothing.
import { refuse, result } from '../router.js';
import { proposeScreen } from '../screen-maker.js';
import { t } from '../../public/i18n.js';

export function screenRoutes(route, { layouts, castModel }) {
  const one = '/v1/screens/:character';
  route('GET', '/v1/screens', () => ({ screens: layouts.list() }));
  route('GET', one, ({ params }) => { const screen = layouts.get(params.character); return screen ? { screen } : refuse(404, t('screens.err.none')); });
  route('PUT', one, async ({ params, body }) => result(layouts.change(params.character, await body())));
  route('POST', `${one}/propose`, async ({ params, body }) => {
    const screen = layouts.get(params.character);
    if (!screen) return refuse(404, t('screens.err.none'));
    return result(await proposeScreen({ text: (await body())?.text, screen, base: layouts.screenOf(params.character).blocks }, (q) => castModel().ask(q)));
  });
}
