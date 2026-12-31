// The tool kit the office lends its plugins: how a persona plugin's tool is defined, checked and told to its
// department's agent. A tool is what the agent uses to do what the office itself never does (make an image,
// publish a post, transcribe a video): the plugin's skill says WHAT to do, its tool says WITH WHAT, by the
// industry's three standard ways:
//
//   cli    a command the agent runs in its folder:   { via: 'cli', command: 'agy -p "… {prompt} … {out}"' }
//   http   a REST call (curl), keys in env vars:     { via: 'http', method, url, headers: { 'x-api-key': '${KEY}' }, body, result }
//   mcp    an MCP server installed in its folder:    { via: 'mcp', url | command + args, tool }
//          or one the agent already has:             { via: 'mcp', server: 'claude_ai_Buffer', tool }  (your Claude
//          account's connector: its tools are mcp__<server>__<tool>; nothing is installed)
//
// Which presets a plugin offers, what its placeholders mean and what to do after are the plugin's own (its
// client/tool.js): this file only knows the shape. The plugin host writes `howTo` in each of the plugin's
// departments' folders (tools/<plugin>.md), installs an MCP tool's server there (`toolConnector`) and gives
// Claude Code the permissions it needs (`toolAllows`). No DOM and no Node: the plugin's settings page and its
// server share it.

export const VIAS = ['cli', 'http', 'mcp'];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH'];

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => (['string', 'number', 'boolean'].includes(typeof v) ? String(v) : '').trim().slice(0, max);
const presetOf = (presets, id) => (typeof id === 'string' && Object.hasOwn(presets, id) ? presets[id] : null);
// a header that carries a credential: its value must come from an environment variable, never be written here
const SECRET_HEADER = /auth|key|token|secret|password|cookie/i;

/**
 * A tool as kept, checked: a preset's id (its whole definition), 'off' or null (none), or a definition (a
 * preset with some fields changed: the preset under, what came on top). Returns { ok, tool } (tool: null for
 * none) or { ok: false, error: { key, ... } } (the plugin says the error in words: `toolError`).
 */
export function cleanTool(v, presets = {}) {
  const bad = (key, extra = {}) => ({ ok: false, error: { key, ...extra } });
  if (v === null || v === undefined || v === '' || v === 'off') return { ok: true, tool: null };
  if (typeof v === 'string') {
    const p = presetOf(presets, v);
    return p ? { ok: true, tool: { preset: v, ...structuredClone(p) } } : bad('preset', { preset: v, presets: Object.keys(presets).join(', ') });
  }
  if (!isObj(v)) return bad('field', { field: 'tool' });
  const of = presetOf(presets, v.preset), base = of ? structuredClone(of) : {};
  const x = { ...base, ...v };
  if (!VIAS.includes(x.via)) return bad('via', { vias: VIAS.join(', ') });
  const tool = { via: x.via, name: str(x.name, 40).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || x.via };
  if (of) tool.preset = v.preset;
  if (x.via === 'cli') {
    tool.command = str(x.command, 2000);
    if (!tool.command) return bad('field', { field: 'command' });
  } else if (x.via === 'http') {
    tool.method = (str(x.method, 10) || 'POST').toUpperCase();
    if (!METHODS.includes(tool.method)) return bad('field', { field: 'method' });
    tool.url = str(x.url, 500);
    if (!/^https?:\/\/\S+$/i.test(tool.url)) return bad('field', { field: 'url' });
    if (x.headers !== undefined && !isObj(x.headers)) return bad('field', { field: 'headers' });
    tool.headers = {};
    for (const [k, hv] of Object.entries(x.headers || {}).slice(0, 20)) {
      const name = str(k, 80), value = str(hv, 500);
      if (!/^[A-Za-z0-9-]+$/.test(name)) return bad('field', { field: 'headers' });
      if (SECRET_HEADER.test(name) && !/\$\{[A-Z_][A-Z0-9_]*\}/.test(value)) return bad('secret', { header: name });
      tool.headers[name] = value;
    }
    tool.body = str(x.body, 20_000);
    tool.result = str(x.result, 1000);
  } else {
    tool.url = str(x.url, 500);
    tool.command = str(x.command, 300);
    tool.args = (Array.isArray(x.args) ? x.args : str(x.args, 9000).split(/\s+/)).map((a) => str(a, 300)).filter(Boolean).slice(0, 30);
    // one the agent already has (a connector of your account): its name as its tools carry it
    const server = str(x.server, 64);
    if (server && !/^[A-Za-z0-9_.-]+$/.test(server)) return bad('field', { field: 'server' });
    if (server) tool.server = server;
    if (tool.url && !/^https?:\/\/\S+$/i.test(tool.url)) return bad('field', { field: 'url' });
    if (!tool.url && !tool.command && !tool.server) return bad('mcp');
    if (tool.server && !tool.url && !tool.command) { delete tool.url; delete tool.command; delete tool.args; }
    if (tool.url) { delete tool.command; tool.args = []; }
    tool.tool = str(x.tool, 300);
  }
  const notes = str(x.notes, 4000);
  if (notes) tool.notes = notes;
  // whether it costs money (one written by hand does, unless you say not) and how much, in words
  tool.paid = x.paid === undefined ? true : x.paid === true || x.paid === 'true';
  const cost = str(x.cost, 300);
  if (cost) tool.cost = cost;
  return { ok: true, tool };
}

/** A kept tool, checked (a bad one is none). */
export const toolOf = (v, presets) => { const r = cleanTool(v, presets); return r.ok ? r.tool : null; };

/** The MCP server a tool installs in a department's folder (an archive connector's shape), or null (one the agent has). */
export function toolConnector(tool) {
  if (tool?.via !== 'mcp' || (!tool.url && !tool.command)) return null;
  return { kind: 'connector', name: tool.name, config: tool.url ? { url: tool.url } : { command: tool.command, args: tool.args || [] } };
}

// the commands a skill itself uses around a tool: making a folder and checking the file
const BASE_ALLOW = ['Bash(mkdir:*)', 'Bash(file:*)', 'Bash(ls:*)'];

/** The Claude Code permissions a tool needs in `-p` (nobody approves a prompt there). */
export function toolAllows(tool) {
  const out = new Set();
  if (!tool) return [];
  if (tool.via === 'cli') {
    // every program of the command (a chain like `yt-dlp … && whisper …` needs each one)
    for (const part of tool.command.split(/&&|\|\||[;|]/)) {
      const exe = part.trim().split(/\s+/)[0];
      if (exe && /^[\w./~-]+$/.test(exe)) out.add(`Bash(${exe}:*)`);
    }
  } else if (tool.via === 'http') ['Bash(curl:*)', 'Bash(base64:*)', 'Bash(jq:*)'].forEach((x) => out.add(x));
  else out.add(`mcp__${tool.server || tool.name}`);
  // a preset whose MCP server answers with a link to what it made (an image): the agent downloads it to its file
  if (tool.via === 'mcp' && tool.download) out.add('Bash(curl:*)');
  BASE_ALLOW.forEach((x) => out.add(x));
  return [...out];
}

/**
 * The same permissions in Antigravity's words (agy, `permissions.allow`): `command(<program>)` for a program and
 * `mcp(<server>/<tool>)` for each tool an MCP server's definition names (the whole server when it names none).
 */
export function agyAllows(tool) {
  if (!tool) return [];
  const out = new Set();
  for (const x of toolAllows(tool)) {
    const cmd = /^Bash\(([^:)]+)(?::\*)?\)$/.exec(x);
    if (cmd) { out.add(`command(${cmd[1]})`); continue; }
    if (!x.startsWith('mcp__')) continue;
    const server = x.slice(5);
    const names = String(tool.tool || '').split(/[\s,]+/).filter((n) => /^[\w.-]{1,80}$/.test(n));
    if (names.length) names.forEach((n) => out.add(`mcp(${server}/${n})`));
    else out.add(`mcp(${server})`);
  }
  return [...out];
}

const sh = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

/**
 * How to use a tool, in Markdown, for the agent (in English, like the skills): the section of the plugin's
 * tools/<plugin>.md its skill reads.
 *   head      the section's title ("Image: make an image")
 *   vars      { placeholder: what it is }
 *   after     what to do with the result (optional)
 *   setup     where the user sets it up, said when there is none ("⚙ › Plugins › Graphic designer")
 */
export function howTo(tool, { head, vars = {}, after = '', setup = '' } = {}) {
  const lines = [`## ${head}`, ''];
  if (!tool) {
    lines.push(`Not configured. Say so and stop: never do it some other way.${setup ? ` It is set up in the office: ${setup}.` : ''}`);
    return lines.join('\n');
  }
  const words = Object.entries(vars).map(([v, d]) => `\`{${v}}\`: ${d}`).join('; ');
  if (tool.via === 'cli') {
    lines.push(`Tool \`${tool.name || 'cli'}\` (a command). Run it from this folder, replacing ${words}:`, '', '```bash', tool.command || '…', '```');
  } else if (tool.via === 'http') {
    const curl = [`curl -sS -X ${tool.method || 'POST'} ${sh(tool.url || 'https://…')}`, ...Object.entries(tool.headers || {}).map(([k, v]) => `  -H "${k}: ${v}"`), ...(tool.body ? ['  -H "content-type: application/json"', `  -d ${sh(tool.body)}`] : [])].join(' \\\n');
    lines.push(`Tool \`${tool.name || 'http'}\` (a REST API). Call it like this, replacing ${words}:`, '', '```bash', curl, '```');
    if (Object.values(tool.headers || {}).some((v) => v.includes('${'))) lines.push('', 'The `${…}` are environment variables: use them as they are; never write a key\'s value in a file, a command you show or a message. If one is not set, say which and stop.');
    if (tool.result) lines.push('', `The answer: ${tool.result}`);
  } else if (tool.server && !tool.url && !tool.command) {
    lines.push(`Tool \`${tool.name || 'mcp'}\` (an MCP server you already have: your account's connector \`${tool.server}\`, nothing to install; its tools are \`mcp__${tool.server}__<tool>\`).${tool.tool ? ` Its tools: ${tool.tool}.` : ''} Use them with ${words}. If you do not have them, say so and stop.`);
  } else {
    lines.push(`Tool \`${tool.name || 'mcp'}\` (an MCP server, already in this folder's MCP config as \`${tool.name || 'mcp'}\`).${tool.tool ? ` Its tools: ${tool.tool}.` : ''} Use them with ${words}.`);
  }
  if (tool.notes) lines.push('', tool.notes);
  if (after) lines.push('', after);
  if (tool.paid) {
    lines.push('', `It costs money${tool.cost ? `: ${tool.cost}` : ''}.`);
    lines.push('', 'The request that asks for this work is the user\'s go-ahead: use the tool directly, without asking for confirmation again, only for what the brief asks (never more), and mention its cost in your result. In a background session, go ahead too: nobody has to answer a prompt.');
  }
  lines.push('', 'If it fails, report its error as it is and stop: never fake the result or reuse an old one as if it were new.');
  return lines.join('\n');
}
