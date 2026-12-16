// The YouTube researcher's transcription tool: what turns a video's audio into text, for the videos without
// captions (the captions the office reads by itself, for free). Its presets and what its placeholders mean,
// shared by her settings page (./index.js) and her server part (../server/index.js). Notes for the agent (English).

export const PRESETS = {
  whisper: {
    via: 'cli', name: 'whisper', paid: false, cost: 'free: it runs on this machine',
    command: "mkdir -p transcripts && yt-dlp -q -x --audio-format mp3 -o 'transcripts/{id}.%(ext)s' '{url}' && whisper 'transcripts/{id}.mp3' --model small --language {lang} --output_format txt --output_dir transcripts",
    notes: 'yt-dlp downloads the audio and OpenAI\'s Whisper (the local one: `pip install openai-whisper`, with ffmpeg) writes transcripts/{id}.txt. Check them first: `command -v yt-dlp whisper ffmpeg`. {lang}: the video\'s language (es, en…); leave the flag out if you do not know it. It is slow on a CPU: about the video\'s length with the small model.',
  },
  openai: {
    via: 'cli', name: 'openai-transcribe', paid: true, cost: '0.003 USD per minute of audio (gpt-4o-mini-transcribe; whisper-1: 0.006)',
    command: "mkdir -p transcripts && yt-dlp -q -x --audio-format mp3 --postprocessor-args 'ffmpeg:-ac 1 -b:a 48k' -o 'transcripts/{id}.%(ext)s' '{url}' && curl -sS https://api.openai.com/v1/audio/transcriptions -H \"Authorization: Bearer $OPENAI_API_KEY\" -F model=gpt-4o-mini-transcribe -F response_format=text -F language={lang} -F file=@transcripts/{id}.mp3 -o transcripts/{id}.txt",
    notes: 'yt-dlp downloads the audio (mono, 48 kbps: about 0.36 MB a minute) and OpenAI\'s API writes transcripts/{id}.txt. It needs OPENAI_API_KEY in the environment: if it is not set, say so and stop. The API takes files up to 25 MB (about 70 minutes like this): split a longer one first (`ffmpeg -i transcripts/{id}.mp3 -f segment -segment_time 1200 -c copy transcripts/{id}-%02d.mp3`) and send the parts in order.',
  },
};

/** What the agent reads (tools/youtube.md): the section, its placeholders and what to do with the text. */
export const HOWTO = {
  head: 'Transcribe: a video\'s audio to text (only the ones without captions)',
  vars: {
    url: 'the video\'s URL',
    id: 'the video\'s id (the 11 characters after v=)',
    lang: 'the video\'s language (es, en…)',
  },
  after: 'Then save the text in the archive with `save_knowledge`: kind `doc`, the video\'s title, `origin` its URL, tags `youtube`, `transcript`, `audio` and its playlist\'s tag (`playlist-<id>`, lowercase) if it has one; the body: `# <title>`, a line with Channel · Duration · URL · "Transcribed from the audio with <tool>", and the text. Delete the audio file afterwards.',
  setup: '⚙ › Plugins › YouTube researcher',
};
