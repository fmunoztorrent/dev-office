// Where an order lands in the code (server/explore.js, codeFootprint), without a model: the files whose
// path and identifiers carry its words (Spanish words by their English names in code), the components
// that hold them, the infrastructure they import; and how the impact map uses it (server/components.js):
// a repo already in gets its components and files, another repo only when a file of its own has it.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { orderTerms, codeFootprint } from '../server/explore.js';
import { mapImpact, briefLines, impactText } from '../server/components.js';
import { unguided } from '../server/guides.js';

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-foot-')));
const write = (root, file, data) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), data); };

// a shop: an API (with a cart, coupons and Redis), a web front and a mailer that knows nothing about coupons
function shop() {
  const api = tmp();
  write(api, 'package.json', JSON.stringify({ name: 'tienda-api', dependencies: { ioredis: '5', express: '4' } }));
  write(api, 'src/cart/cartService.js', "import Redis from 'ioredis';\nexport async function addItem(cartId, item) { /* … */ }\n");
  write(api, 'src/cart/cartRoutes.js', "import { addItem } from './cartService.js';\n");
  write(api, 'src/users/userRoutes.js', 'export const list = () => [];\n');
  write(api, 'locales/es.json', '{ "cupon": "Cupón de descuento" }');
  const web = tmp();
  write(web, 'package.json', JSON.stringify({ name: 'tienda-web' }));
  write(web, 'src/components/CouponField.vue', '<template><input v-model="couponCode" /></template>\n');
  write(web, 'src/pages/Home.vue', '<template><h1>Hola</h1></template>\n');
  const mail = tmp();
  write(mail, 'package.json', JSON.stringify({ name: 'mailer' }));
  write(mail, 'src/send.js', 'export function send(to, body) {}\n');
  return { api, web, mail };
}

test('las palabras de un pedido que pueden estar en el código: sin verbos ni relleno, y en inglés', () => {
  const words = orderTerms('Agrega cupones de descuento al carrito de compras').map((x) => x.word);
  assert.deepEqual(words, ['cupon', 'descuento', 'carrito', 'compra']);
  const cupon = orderTerms('cupones').find((x) => x.word === 'cupon');
  assert.ok(cupon.alts.includes('coupon'), 'cupón se busca como coupon');
  assert.deepEqual(orderTerms('Fix the bug in the page'), [], 'nada que buscar');
  assert.deepEqual(orderTerms('Add categories to orders').map((x) => x.word), ['category', 'order'], 'en singular');
});

test('dónde cae un pedido en cada repo: archivos, componentes e infraestructura; un repo sin sus palabras queda fuera', () => {
  const { api, web, mail } = shop();
  const repos = [
    { id: 'api', path: api, components: [{ name: 'cart', path: 'src/cart' }, { name: 'users', path: 'src/users' }] },
    { id: 'web', path: web, components: [] },
    { id: 'mail', path: mail, components: [] },
  ];
  const fp = codeFootprint('Que el carrito acepte cupones de descuento', repos);
  const by = Object.fromEntries(fp.map((x) => [x.id, x]));
  assert.equal(by.mail, undefined, 'el mailer no tiene nada de eso');
  assert.ok(by.api.files.some((f) => f.rel === 'src/cart/cartService.js'));
  assert.ok(!by.api.files.some((f) => f.rel.startsWith('locales/')), 'las traducciones no cuentan');
  assert.deepEqual(by.api.components, ['cart']);
  assert.deepEqual(by.api.techs, ['Redis'], 'cartService importa ioredis');
  assert.equal(by.api.strong, true);
  assert.deepEqual(by.web.files.map((f) => f.rel), ['src/components/CouponField.vue']);
  assert.equal(by.web.strong, true, 'un archivo con «coupon» en su nombre, y ningún otro repo lo tiene');
  const user = codeFootprint('Agrega la fecha de nacimiento al usuario', [...repos, { id: 'u2', path: (() => { const d = tmp(); write(d, 'src/user.js', ''); return d; })(), components: [] }, { id: 'u3', path: (() => { const d = tmp(); write(d, 'models/User.py', ''); return d; })(), components: [] }]);
  assert.ok(user.every((x) => !x.strong), 'user está en casi todos: no dice dónde');
});

test('el impacto con el código: componentes del repo elegido, otro repo que lo tiene, su infraestructura y las líneas del encargo', () => {
  const { api, web, mail } = shop();
  const project = (id, dir, components = []) => ({ id, name: id, path: dir, harness: 'pi', kind: 'service', infra: id === 'api' ? [{ kind: 'cache', tech: 'Redis' }] : [], components });
  const map = [{ id: 'main', name: '', projects: [project('api', api, [{ name: 'cart', path: 'src/cart' }, { name: 'users', path: 'src/users' }]), project('web', web), project('mail', mail)], systems: [] }];
  const text = 'Que el carrito acepte cupones de descuento';
  const footprint = codeFootprint(text, map[0].projects);
  const m = mapImpact(map, text, { targets: ['api'], footprint });
  const p = (id) => m.departments[0].projects.find((x) => x.id === id);
  assert.equal(p('api').why, 'chosen');
  assert.deepEqual(p('api').components.filter((c) => c.impacted).map((c) => c.name), ['cart']);
  assert.equal(p('web').why, 'code', 'el front también tiene cupones');
  assert.equal(p('web').via, 'src/components/CouponField.vue');
  assert.equal(p('mail').impacted, false);
  const redis = m.resources.find((r) => r.tech === 'Redis');
  assert.equal(redis.impacted, 'code');
  assert.equal(redis.via, 'src/cart/cartService.js');
  const lines = briefLines(m, 'api');
  assert.ok(lines.some((l) => l.startsWith('🔎 ') && l.includes('src/cart/cartService.js')), lines.join('\n'));
  assert.match(impactText(m), /web — su código lo tiene \(src\/components\/CouponField\.vue\)/);
  // without the footprint, as before: only what it names
  assert.equal(mapImpact(map, text, { targets: ['api'] }).departments[0].projects.find((x) => x.id === 'web').impacted, false);
});

test('la pizarra muestra el pedido sin las líneas de su impacto', () => {
  const brief = '📁 Sólo en /x\n🧭 Flujo simple [simple]\n│ paso\n\n🧩 Componentes: cart\n🔎 Por dónde empezar: a.js\n🗄 Toca Redis\n\nQue el carrito acepte cupones';
  assert.equal(unguided(brief), 'Que el carrito acepte cupones');
  assert.equal(unguided('Arreglar el 🔎 buscador'), 'Arreglar el 🔎 buscador');
});
