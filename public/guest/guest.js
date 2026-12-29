// The page of someone you invited: whom they may ask, one box to write in, and how what they asked is going. It knows
// nothing of the game: it asks the office's door (server/guest-door.js) from wherever the page came, this computer or a
// relay on the internet, and the words come from there too, in the office's language.
//
// The key is what follows the # of the address: a browser never sends that part, so it goes only in our header. What
// comes back was written by an agent or a person: it is only ever put on the page as text.

const room = document.getElementById('room');
const key = () => decodeURIComponent(location.hash.slice(1));
const EVERY = 4000, OPEN = ['waiting', 'working', 'asking'];
let words = {}, last = null, shown = '', timer = null;
const st = { pick: null, text: '', answers: {}, images: new Map() };

function h(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter(Boolean));
  return e;
}

async function call(path, body) {
  try {
    const r = await fetch(`v1/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${key()}` }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
    return await r.json();
  } catch { return { ok: false, offline: true, error: words.offline || 'No connection. Try again. · Sin conexión. Prueba otra vez.' }; }
}

/** Does something and draws how things are after it. */
const act = (path, body, done = () => {}) => async (e) => {
  const box = e.currentTarget.closest('.card'), problem = box.querySelector('.bad');
  for (const b of box.querySelectorAll('button')) b.disabled = true;
  const out = await call(path, body());
  if (out.ok) { done(); shown = ''; return look(); }
  problem.textContent = out.error || '?';
  for (const b of box.querySelectorAll('button')) b.disabled = false;
};

function form(me) {
  const all = me.characters.flatMap((c) => c.can.map((a) => ({ c, a, id: `${c.id} ${a.id}` })));
  const free = all.filter((x) => x.c.ready);
  if (!free.length) return h('p', { class: 'soft', text: words.nobody });
  if (!free.some((x) => x.id === st.pick)) st.pick = free[0].id;
  const text = h('textarea', { maxlength: 2000, placeholder: words.write, 'aria-label': words.write, oninput: (e) => { st.text = e.target.value; } });
  text.value = st.text;
  const send = act('asks', () => { const { c, a } = all.find((x) => x.id === st.pick); return { character: c.id, can: a.id, text: st.text }; }, () => { st.text = ''; });
  return h('section', { class: 'card' },
    h('h2', { text: words.what }),
    h('div', { class: 'who', role: 'radiogroup', 'aria-label': words.what }, all.map(({ c, a, id }) => h('label', {},
      h('input', { type: 'radio', name: 'who', value: id, checked: id === st.pick, disabled: !c.ready, onchange: () => { st.pick = id; } }), h('b', { text: `${c.icon} ${a.label}`.trim() }), h('span', { text: c.name })))),
    text, h('p', { class: 'bad', role: 'status' }),
    h('button', { type: 'button', class: 'main', disabled: !me.left, onclick: (e) => (st.text.trim() ? send(e) : text.focus()), text: words.send }),
    h('p', { class: 'soft', text: `${words[me.auto ? 'auto' : 'asksFirst']} ${words.left.replace('{n}', me.left)}` }));
}

function image(ask, f) {
  const id = `${ask.id}/${f.n}`, img = h('img', { alt: f.name });
  if (st.images.has(id)) { img.src = st.images.get(id); return img; }
  fetch(`v1/asks/${ask.id}/files/${f.n}`, { headers: { authorization: `Bearer ${key()}` } }).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) { st.images.set(id, URL.createObjectURL(b)); img.src = st.images.get(id); } }).catch(() => {});
  return img;
}

function asked(x) {
  const out = [h('div', { class: 'top' }, h('b', { text: `${x.icon} ${x.name}`.trim() }), h('span', { class: `state ${x.status}`, text: words[x.status] || x.status })), h('p', { class: 'soft', text: x.text })];
  if (x.status === 'working') out.push(h('p', { text: x.progress || words.now }));
  if (x.status === 'failed') out.push(h('p', { text: words.failed }));
  if (x.result) out.push(h('p', { class: 'result', text: x.result }));
  for (const f of x.files) out.push(f.image ? image(x, f) : h('p', { class: 'soft', text: `${f.name} · ${words.fileThere}` }));
  if (x.status === 'asking' && x.question) {
    const reply = (body) => act(`asks/${x.id}/answer`, body, () => { delete st.answers[x.id]; });
    const text = h('textarea', { maxlength: 2000, 'aria-label': words.answer, oninput: (e) => { st.answers[x.id] = e.target.value; } });
    text.value = st.answers[x.id] || '';
    out.push(h('p', {}, h('b', { text: x.question.text })),
      x.question.options && h('div', { class: 'row' }, x.question.options.map((o) => h('button', { type: 'button', onclick: reply(() => ({ text: o })), text: o }))),
      text, h('div', { class: 'row' }, h('button', { type: 'button', class: 'main', onclick: (e) => (text.value.trim() ? reply(() => ({ text: text.value }))(e) : text.focus()), text: words.answer }),
        h('button', { type: 'button', onclick: reply(() => ({ skip: true })), text: words.decide })));
  }
  out.push(h('p', { class: 'bad', role: 'status' }));
  if (OPEN.includes(x.status)) out.push(h('button', { type: 'button', class: 'quiet', onclick: act(`asks/${x.id}/cancel`, () => ({})), text: words.cancel }));
  return h('article', { class: 'card' }, out);
}

function draw(me) {
  document.documentElement.lang = me.lang;
  room.replaceChildren(h('header', {}, h('h1', { text: words.hello.replace('{name}', me.name) })), form(me), h('h2', { text: words.yours }), ...(me.asks.length ? me.asks.map(asked) : [h('p', { class: 'soft', text: words.none })]));
}

/** How things are now. It is drawn only when something changed, and never while you write. */
async function look() {
  clearTimeout(timer);
  const me = await call('me');
  if (me.ok) {
    words = me.words; last = me;
    const now = JSON.stringify(me), writing = document.activeElement?.tagName === 'TEXTAREA';
    if (now !== shown && !(shown && writing)) { shown = now; draw(me); }
  } else if (!last || !me.offline) { last = null; shown = ''; room.replaceChildren(h('h1', { text: 'Dev Team Office' }), h('p', { text: me.error || '?' })); if (!me.offline) return; }
  // (out of sight it waits for you to come back)
  if (!document.hidden) timer = setTimeout(look, EVERY);
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
addEventListener('hashchange', () => { last = null; shown = ''; look(); });
look();
