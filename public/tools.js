// The tools of the departments that are not software: what the office's agents use to do the jobs the
// office itself never does (make an image, publish a post). A department's skill says WHAT to do (the
// graphic designer writes the art brief; the community manager writes for each network); the tool says
// WITH WHAT, and each company picks its own, by the industry's three standard ways:
//
//   cli    a command the agent runs in its folder:   { via: 'cli', command: 'agy -p "… {prompt} … {out}"' }
//   http   a REST call (curl), keys in env vars:     { via: 'http', method, url, headers: { 'x-api-key': '${KEY}' }, body, result }
//   mcp    an MCP server installed in its folder:    { via: 'mcp', url | command + args, tool }
//
// Presets fill one in (Antigravity, ComfyUI, OpenAI, Gemini, Buffer); anything else (Higgsfield,
// Replicate, fal, your own script…) is written by hand with its own docs. They are kept in prefs.tools
// ({ image, publish }), and the office writes how to use them in each department's folder (TOOLS.md,
// server/tools.js), the file its skills read. No DOM and no Node: the settings area and the server
// share it.

import { t } from './i18n.js';

/** What a tool does, the department kinds that use it and the placeholders its command, URL or body take. */
export const CAPABILITIES = {
  image: { kinds: ['marketing'], vars: ['prompt', 'out', 'ratio'] },
  publish: { kinds: ['marketing'], vars: ['text', 'image', 'channels', 'when'] },
};
export const CAPABILITY_IDS = Object.keys(CAPABILITIES);
export const VIAS = ['cli', 'http', 'mcp'];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH'];

/** Buffer's MCP server (OAuth: you sign in once from your agent, no key in any file). */
export const BUFFER_MCP = 'https://mcp.buffer.com/mcp';

// The presets: ready to use, or a starting point to change. Their notes are for the agent (in English).
export const PRESETS = {
  image: {
    antigravity: {
      via: 'cli', name: 'antigravity',
      command: 'agy -p "Generate an image with your image generation tool (Nano Banana). Brief: {prompt}. Aspect ratio: {ratio}. Save it as a PNG at {out}. Reply only with the file\'s path."',
      notes: 'Antigravity\'s CLI (`agy`), which makes the image with Nano Banana. Check it first: `command -v agy` (`agy --help` lists the flags of the installed version). If it stops to ask for a permission, run it again adding `--dangerously-skip-permissions`: the prompt only lets it write that file.',
    },
    comfyui: {
      via: 'http', name: 'comfyui', method: 'POST', url: 'http://127.0.0.1:8188/prompt', headers: {},
      body: '{"prompt": <the workflow in API format (workflow.json in this folder), with its positive prompt text set to {prompt}>}',
      result: 'The answer has a prompt_id. Ask GET http://127.0.0.1:8188/history/<prompt_id> until it lists the outputs, and download each image from GET http://127.0.0.1:8188/view?filename=<filename>&subfolder=<subfolder>&type=output to {out}.',
      notes: 'A ComfyUI running on this machine. The workflow is exported from ComfyUI with "Export (API)" and saved as workflow.json in this folder; if it is not there, say so.',
    },
    openai: {
      via: 'http', name: 'openai-images', method: 'POST', url: 'https://api.openai.com/v1/images/generations',
      headers: { Authorization: 'Bearer ${OPENAI_API_KEY}' },
      body: '{"model": "gpt-image-1", "prompt": "{prompt}", "size": "1024x1024"}',
      result: 'data[0].b64_json is the image in base64: decode it to {out}.',
      notes: 'OpenAI\'s image API. Sizes: 1024x1024 (1:1), 1024x1536 (portrait), 1536x1024 (landscape).',
    },
    gemini: {
      via: 'http', name: 'gemini-images', method: 'POST', url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
      headers: { 'x-goog-api-key': '${GEMINI_API_KEY}' },
      body: '{"contents": [{"parts": [{"text": "{prompt} Aspect ratio: {ratio}."}]}]}',
      result: 'The image is in candidates[0].content.parts[*].inlineData.data (base64): decode it to {out}.',
      notes: 'Gemini\'s API with its image model (Nano Banana).',
    },
  },
  publish: {
    buffer: {
      via: 'mcp', name: 'buffer', url: BUFFER_MCP, tool: 'get_account, list_channels, create_post, upload_asset, create_idea, list_posts, get_aggregated_post_metrics',
      notes: 'Buffer. First get_account (the organization) and list_channels (the channel ids): never guess an id. A post goes to the queue (addToQueue) unless the brief says "now"; times in the account\'s time zone (get_account gives the current time), never in the past. Upload each image with upload_asset and attach it by its id. If the tools ask to sign in: you sign in once from the agent (Claude Code: `/mcp` → buffer).',
    },
  },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => String(v ?? '').trim().slice(0, max);
// a header that carries a credential: its value must come from an environment variable, never be written here
const SECRET_HEADER = /auth|key|token|secret|password|cookie/i;

/**
 * A tool as kept, checked: a preset's id (its whole definition), 'off' or null (none), or a definition.
 * Returns { ok, tool } (tool: null for none) or { ok: false, error }.
 */
export function cleanTool(cap, v) {
  const bad = (key, error = t('err.toolField', { key })) => ({ ok: false, error });
  if (!CAPABILITIES[cap]) return bad('', t('err.toolCapability', { cap, caps: CAPABILITY_IDS.join(', ') }));
  if (v === null || v === undefined || v === '' || v === 'off') return { ok: true, tool: null };
  if (typeof v === 'string') {
    const p = PRESETS[cap][v];
    return p ? { ok: true, tool: { preset: v, ...structuredClone(p) } } : bad('', t('err.toolPreset', { preset: v, presets: Object.keys(PRESETS[cap]).join(', ') }));
  }
  if (!isObj(v)) return bad(cap);
  // a preset with some fields changed: the preset under, what came on top
  const base = v.preset && PRESETS[cap][v.preset] ? structuredClone(PRESETS[cap][v.preset]) : {};
  const x = { ...base, ...v };
  if (!VIAS.includes(x.via)) return bad('via', t('err.toolVia', { vias: VIAS.join(', ') }));
  const tool = { via: x.via, name: str(x.name, 40).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || x.via };
  if (v.preset && PRESETS[cap][v.preset]) tool.preset = v.preset;
  if (x.via === 'cli') {
    tool.command = str(x.command, 2000);
    if (!tool.command) return bad('command');
  } else if (x.via === 'http') {
    tool.method = String(x.method || 'POST').toUpperCase();
    if (!METHODS.includes(tool.method)) return bad('method');
    tool.url = str(x.url, 500);
    if (!/^https?:\/\/\S+$/i.test(tool.url)) return bad('url');
    if (x.headers !== undefined && !isObj(x.headers)) return bad('headers');
    tool.headers = {};
    for (const [k, hv] of Object.entries(x.headers || {}).slice(0, 20)) {
      const name = str(k, 80), value = str(hv, 500);
      if (!/^[A-Za-z0-9-]+$/.test(name)) return bad('headers');
      if (SECRET_HEADER.test(name) && !/\$\{[A-Z_][A-Z0-9_]*\}/.test(value)) return bad('headers', t('err.toolSecret', { header: name }));
      tool.headers[name] = value;
    }
    tool.body = str(x.body, 20_000);
    tool.result = str(x.result, 1000);
  } else {
    tool.url = str(x.url, 500);
    tool.command = str(x.command, 300);
    tool.args = (Array.isArray(x.args) ? x.args : String(x.args ?? '').split(/\s+/)).map((a) => str(a, 300)).filter(Boolean).slice(0, 30);
    if (tool.url && !/^https?:\/\/\S+$/i.test(tool.url)) return bad('url');
    if (!tool.url && !tool.command) return bad('url', t('err.toolMcp'));
    if (tool.url) { delete tool.command; tool.args = []; }
    tool.tool = str(x.tool, 300);
  }
  const notes = str(x.notes, 4000);
  if (notes) tool.notes = notes;
  return { ok: true, tool };
}

/** The tools as kept in prefs ({ image, publish }), each one checked (the bad ones are none). */
export function toolsOf(prefs) {
  const raw = isObj(prefs?.tools) ? prefs.tools : {};
  return Object.fromEntries(CAPABILITY_IDS.map((cap) => { const r = cleanTool(cap, raw[cap]); return [cap, r.ok ? r.tool : null]; }));
}

/** The MCP server a tool installs in a department's folder (an archive connector's shape), or null. */
export function toolConnector(tool) {
  if (tool?.via !== 'mcp') return null;
  return { kind: 'connector', name: tool.name, config: tool.url ? { url: tool.url } : { command: tool.command, args: tool.args || [] } };
}

const sh = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

// For the agent, in English like the skills: how to use one capability's tool.
const HEADS = { image: 'Image: make an image', publish: 'Publish: post on the social networks' };
const VARS = {
  prompt: 'the art brief, in English', out: 'the absolute path of the PNG to write (assets/images/<yyyy-mm-dd>-<what>.png)', ratio: 'the aspect ratio (1:1, 4:5, 9:16, 16:9)',
  text: 'the copy of the post', image: 'the path of its image (if any)', channels: 'the networks or channels', when: '"queue" (default), "now" only when the brief says so, or an ISO date',
};

/** How to use a capability's tool, in Markdown: the section of TOOLS.md the skills read. */
export function howTo(cap, tool) {
  const lines = [`## ${HEADS[cap] || cap}`, ''];
  if (!tool) {
    lines.push(`Not configured. Say so and stop: never do it some other way. It is set up in the office: ⚙ › Tools, or \`dev-team-office config tools.${cap} <${Object.keys(PRESETS[cap] || {}).join('|') || 'preset'}>\`.`);
    return lines.join('\n');
  }
  const vars = (CAPABILITIES[cap]?.vars || []).map((v) => `\`{${v}}\`: ${VARS[v]}`).join('; ');
  if (tool.via === 'cli') {
    lines.push(`Tool \`${tool.name || 'cli'}\` (a command). Run it from this folder, replacing ${vars}:`, '', '```bash', tool.command || '…', '```');
  } else if (tool.via === 'http') {
    const curl = [`curl -sS -X ${tool.method || 'POST'} ${sh(tool.url || 'https://…')}`, ...Object.entries(tool.headers || {}).map(([k, v]) => `  -H "${k}: ${v}"`), ...(tool.body ? ['  -H "content-type: application/json"', `  -d ${sh(tool.body)}`] : [])].join(' \\\n');
    lines.push(`Tool \`${tool.name || 'http'}\` (a REST API). Call it like this, replacing ${vars}:`, '', '```bash', curl, '```');
    if (Object.values(tool.headers || {}).some((v) => v.includes('${'))) lines.push('', 'The `${…}` are environment variables: use them as they are; never write a key\'s value in a file, a command you show or a message. If one is not set, say which and stop.');
    if (tool.result) lines.push('', `The answer: ${tool.result}`);
  } else {
    lines.push(`Tool \`${tool.name || 'mcp'}\` (an MCP server, already in this folder's MCP config as \`${tool.name || 'mcp'}\`).${tool.tool ? ` Its tools: ${tool.tool}.` : ''} Use them with ${vars}.`);
  }
  if (tool.notes) lines.push('', tool.notes);
  lines.push('', 'If it fails, report its error as it is and stop: never fake the result or reuse an old one as if it were new.');
  return lines.join('\n');
}

/** TOOLS.md for a department of that kind: how to use each of its tools. */
export function toolsFile(kind, tools) {
  const caps = CAPABILITY_IDS.filter((c) => CAPABILITIES[c].kinds.includes(kind));
  if (!caps.length) return null;
  return [TOOLS_MARK, '# Tools', '', 'How this department does what its skills ask. The office writes this file from its settings (⚙ › Tools): do not edit it here, it is rewritten.', '', ...caps.map((c) => `${howTo(c, tools?.[c] || null)}\n`)].join('\n');
}
export const TOOLS_MARK = '<!-- dev-team-office: tools (written by the office from ⚙ › Tools) -->';
