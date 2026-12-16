// The graphic-design plugin's texts (English), under plugins.graphic-design.
export default {
  persona: { title: 'Graphic designer', topic: 'Images with the tool you pick' },
  settings: { hint: 'What she makes the images with. Her skill says how to write the art brief; this tool, with what. The office writes how to use it in her departments\' folders (tools/graphic-design.md), with the MCP server and the permissions it needs; it never runs it itself.' },
  balance: {
    title: 'Her tool\'s balance', label: 'Balance', read: 'See balance', reread: 'Read it again', reading: 'Reading the balance…', unread: 'She has not read her tool\'s balance yet.',
    credits: '{n} credits', at: 'read at {at}', none: 'Her agent brought no balance (the tool does not tell it).', noTool: 'She has no image tool yet.',
    brief: 'Use the graphic-design skill: read your image tool\'s balance (tools/graphic-design.md), without making any image or spending anything: no need to ask. Higgsfield: its balance tool; Antigravity: `agy usage`; one that does not tell it: say so. Deliver it with deliver_work, with data: { credits: <number or null>, plan: "<its plan>", note: "<the rest, in one line>" }.',
  },
  gallery: {
    title: 'Prompt gallery', hint: 'The prompts you keep for a kind of image. They go in tools/graphic-design.md: when a brief names one («its name») or asks for that kind of image, she starts from it (its style and its layout), fills its [BRACKETED] parts with the content and says which one she used. It is every persona of hers\'.',
    empty: 'No saved prompts yet.', name: 'Name', namePh: 'Its name (technical article infographic)', text: 'Prompt', textPh: 'The whole prompt, with its [BRACKETED] parts for the content',
    save: 'Save prompt', update: 'Save changes', cancel: 'Cancel', edit: 'Edit', remove: 'Remove', removeAsk: 'Remove the prompt «{name}» from the gallery?',
    saved: 'Prompt «{name}» saved', removed: 'Prompt «{name}» removed',
    err: { name: 'Give it a name (letters or numbers).', text: 'Write the prompt (up to {n} characters).', taken: 'There is already a prompt called «{name}».', full: 'The gallery already has {n} prompts: remove one first.', unknown: 'That prompt is gone.' },
  },
  presets: { antigravity: 'Antigravity · Nano Banana (CLI)', 'higgsfield-claude': 'Higgsfield (your Claude account\'s connector)', higgsfield: 'Higgsfield (MCP, your account)', comfyui: 'ComfyUI on this machine (REST)', openai: 'OpenAI Images (REST)', gemini: 'Gemini · Nano Banana (REST)' },
};
