// Where the domain keeps its things, as a port: the rules of server/domain know these four functions and nothing of what
// is behind them. The office lends one on its database (Store.records); this file has the one in memory, and the check
// any other one has to pass (a file, a service), so changing where things are kept never touches a rule.
//
//   all()        every record, the oldest first
//   get(id)      one, or null
//   save(row)    keeps it whole (`row.id` says which): a new one goes last, one that was there keeps its place
//   remove(id)   whether there was one
//
// What it gives is always a copy: changing it changes nothing until it is saved.

export const REPOSITORY = Object.freeze(['all', 'get', 'save', 'remove']);

export function memoryRepository() {
  const rows = new Map();
  return {
    all: () => [...rows.values()].map((r) => structuredClone(r)),
    get: (id) => (rows.has(String(id)) ? structuredClone(rows.get(String(id))) : null),
    save: (row) => { rows.set(String(row.id), structuredClone(row)); return row; },
    remove: (id) => rows.delete(String(id)),
  };
}

/** Whether an empty repository keeps the contract: { ok, errors }. It leaves it empty. */
export function checkRepository(repo) {
  const errors = [], must = (ok, what) => { if (!ok) errors.push(what); };
  for (const k of REPOSITORY) must(typeof repo?.[k] === 'function', `${k}: a function`);
  if (errors.length) return { ok: false, errors };
  try {
    must(repo.all().length === 0, 'all: empty at first');
    must(repo.get('a') === null, 'get: null when there is none');
    must(repo.remove('a') === false, 'remove: false when there was none');
    const row = { id: 'a', list: [{ n: 1 }] };
    repo.save(row); repo.save({ id: 'b' });
    row.list[0].n = 2;
    must(repo.get('a')?.list?.[0]?.n === 1, 'save: keeps what it was given, not the object');
    const got = repo.get('a'); got.list.push(1);
    must(repo.get('a').list.length === 1, 'get: a copy');
    repo.save({ id: 'a', list: [] });
    must(repo.all().map((r) => r.id).join() === 'a,b', 'all: the oldest first, and one saved again keeps its place');
    must(repo.remove('a') === true && repo.get('a') === null, 'remove: takes it out');
    repo.remove('b');
  } catch (err) { errors.push(`it throws: ${err.message}`); }
  return { ok: !errors.length, errors };
}
