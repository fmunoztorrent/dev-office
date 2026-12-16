// The graphic designer's tool: what she makes images with. Its presets and what its placeholders mean, shared by
// her settings page (./index.js) and her server part (../server/index.js). Their notes are for the agent (English).

export const PRESETS = {
  antigravity: {
    via: 'cli', name: 'antigravity', paid: false,
    command: 'agy -p "Generate an image with your image generation tool (Nano Banana). Brief: {prompt}. Aspect ratio: {ratio}. Save it as a PNG at {out}. Reply only with the file\'s path."',
    notes: 'Antigravity\'s CLI (`agy`), which makes the image with Nano Banana. Check it first: `command -v agy` (`agy --help` lists the flags of the installed version). If it stops to ask for a permission, run it again adding `--dangerously-skip-permissions`: the prompt only lets it write that file.',
  },
  comfyui: {
    via: 'http', name: 'comfyui', paid: false, method: 'POST', url: 'http://127.0.0.1:8188/prompt', headers: {},
    body: '{"prompt": <the workflow in API format (workflow.json in this folder), with its positive prompt text set to {prompt}>}',
    result: 'The answer has a prompt_id. Ask GET http://127.0.0.1:8188/history/<prompt_id> until it lists the outputs, and download each image from GET http://127.0.0.1:8188/view?filename=<filename>&subfolder=<subfolder>&type=output to {out}.',
    notes: 'A ComfyUI running on this machine. The workflow is exported from ComfyUI with "Export (API)" and saved as workflow.json in this folder; if it is not there, say so.',
  },
  openai: {
    via: 'http', name: 'openai-images', paid: true, cost: 'about 0.04 USD per 1024x1024 image (gpt-image-1, medium quality)', method: 'POST', url: 'https://api.openai.com/v1/images/generations',
    headers: { Authorization: 'Bearer ${OPENAI_API_KEY}' },
    body: '{"model": "gpt-image-1", "prompt": "{prompt}", "size": "1024x1024"}',
    result: 'data[0].b64_json is the image in base64: decode it to {out}.',
    notes: 'OpenAI\'s image API. Sizes: 1024x1024 (1:1), 1024x1536 (portrait), 1536x1024 (landscape).',
  },
  gemini: {
    via: 'http', name: 'gemini-images', paid: true, cost: 'about 0.04 USD per image (gemini-2.5-flash-image)', method: 'POST', url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
    headers: { 'x-goog-api-key': '${GEMINI_API_KEY}' },
    body: '{"contents": [{"parts": [{"text": "{prompt} Aspect ratio: {ratio}."}]}]}',
    result: 'The image is in candidates[0].content.parts[*].inlineData.data (base64): decode it to {out}.',
    notes: 'Gemini\'s API with its image model (Nano Banana).',
  },
};

/** What the agent reads (tools/graphic-design.md): the section and its placeholders. */
export const HOWTO = {
  head: 'Image: make an image',
  vars: {
    prompt: 'the art brief, in English',
    out: 'the absolute path of the PNG to write (assets/images/<yyyy-mm-dd>-<what>.png)',
    ratio: 'the aspect ratio (1:1, 4:5, 9:16, 16:9)',
  },
  setup: '⚙ › Plugins › Graphic designer',
};
