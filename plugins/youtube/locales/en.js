// The YouTube plugin's texts (English): the host keeps them under plugins.youtube (server/plugins.js).
export default {
  "lang": "en",
  "desk": {
    "from": "R&D's YouTube researcher",
    "presets": {
      "tutorial": {
        "name": "Step-by-step tutorial",
        "description": "Turns the material into a practical guide the reader can follow.",
        "body": "Structure the article as a practical, step-by-step tutorial the reader can follow along with. Numbered steps for anything sequential and prerequisites up front. Concrete commands, code, settings and values over abstract description; code in fenced blocks with a language tag. Where the sources show a decision point, say what to choose and why. Close with common pitfalls and how to recognise them."
      },
      "executive": {
        "name": "Executive summary",
        "description": "Short and decision-oriented, for someone who will not watch the videos.",
        "body": "Write for a busy decision-maker who will not watch the videos. Open with a short list of the key takeaways: the 3 to 5 points that actually matter. Keep it tight: implications, trade-offs, costs and risks over mechanics or steps. Short paragraphs and plain language; expand an acronym the first time it appears."
      },
      "beginners": {
        "name": "Beginner's guide",
        "description": "Assumes zero prior context and defines every term.",
        "body": "Assume the reader is completely new to the topic. Define every term and acronym the first time it appears, and explain why something matters before how it works. Analogies and small examples instead of jargon. Short sentences; never assume familiarity with a tool."
      },
      "deep": {
        "name": "Deep dive",
        "description": "Technical and thorough, for experienced readers.",
        "body": "Write for an experienced practitioner who wants depth, not an introduction. Go into mechanisms, edge cases and trade-offs; skip the background they already have. Where the sources disagree or leave something open, say so explicitly. Be precise with numbers, versions and naming."
      },
      "comparison": {
        "name": "Comparison",
        "description": "Contrasts the approaches or tools in the sources.",
        "body": "Organise the article as a comparison of the approaches, tools or positions in the sources, with at least one Markdown table contrasting them on what actually tells them apart. Give each option a fair treatment, and say when each one is the right pick. Only compare on what the sources support: leave a cell blank rather than guess."
      },
      "social": {
        "name": "Post for social media",
        "description": "Organic prose, ready to publish.",
        "body": "Write the body as an organic social media post ready to publish: organic prose, natural and flowing, not a transcript and not a numbered list of points. Open with a hook that says what this is and the concrete benefit of reading; develop it in short paragraphs, one idea each, explaining why it matters with a concrete example or action; close with a clear invitation to read the article or try the tool or idea. No timestamps, no `[mm:ss]`, no `?t=` links, no numbering of the transcript's points (`1/`, `**1/8**`, `1.`) and no sources section with minutes. If you mention the source, one discreet line at the end with the video link, no timestamp."
      },
      "skill": {
        "name": "For a skill",
        "description": "Its key conclusions become a skill for the agents.",
        "body": "The article is the raw material of a skill for the company's agents: favour what can be applied (how to do it, in what order, what to check, what to avoid) over narration. Write its key conclusions as rules a skill can carry as they are."
      },
      "instructions": {
        "name": "To improve instructions",
        "description": "Its key conclusions improve a department's or project's instructions.",
        "body": "The article is to improve how a team of the company works: favour practices, constraints and known failures that change how the work is done. Write its key conclusions as short, imperative instructions, ready to paste."
      },
      "standards": {
        "name": "For the company's standards",
        "description": "Its key conclusions improve the standards on top of every directive.",
        "body": "The article is to improve the whole company's standards (what goes on top of every directive and brief): favour what holds for any project. Write its key conclusions as short, imperative standards, ready to paste."
      }
    },
    "field": {
      "name": "the name",
      "description": "the description",
      "body": "the instructions",
      "prompt": "your direction"
    },
    "err": {
      "name": "give the template a name",
      "body": "the instructions cannot be empty",
      "long": "{field}: {n} characters at most",
      "preset": "a gallery template cannot be changed: duplicate it",
      "template": "there is no such template",
      "noVideos": "tick at least one video",
      "accept": "{n} video(s) have no captions ({min} min): accept transcribing them or untick them",
      "noTranscripts": "none of those videos has a transcript: an article is not asked for without sources",
      "request": "there is no such request"
    },
    "brief": {
      "head": "🎬 R&D · YouTube: write ONE article from {n} video(s) of the playlist \"{playlist}\" ({url}). Use the «youtube-research» skill, action «Article».",
      "headTopic": "🎬 R&D · YouTube: write ONE article from {n} video(s) I picked about \"{playlist}\". Use the «youtube-research» skill, action «Article».",
      "forCompany": "Its key conclusions (proposals) are for the company's standards: each one { target: \"company\", text }.",
      "forOffice": "Its key conclusions (proposals) are for the instructions of \"{name}\": each one { target: \"{id}\", text }.",
      "forSkill": "Its key conclusions (proposals) are the base of a skill for the agents: write them as rules a skill can carry as they are (target \"company\").",
      "forNone": "The article is only for reading, not to add anything to the game: do not write key conclusions (leave proposals empty or omit proposals).",
      "direction": "Direction from the author:",
      "social": "This is for social media: write organic post prose, with a hook and a call to action to read on; never include timestamps (`[mm:ss]`), `?t=` links, numbered transcript points (`1/`, `**1/8**`) or a chapter-by-chapter dump.",
      "sources": "The sources, in order:",
      "transcribe": "No captions, AUTHORIZED to transcribe ({min} min): {title} ({url})",
      "titleOnly": "No transcript (goes in by its title only; do not transcribe it): {title} ({url})",
      "save": "Save it with the dev-team-office MCP tool save_knowledge: kind \"article\", with the tags {tags} besides its topics, excerpt, imagePrompt in English and proposals. Do not change files.",
      "saveNone": "Save it with the dev-team-office MCP tool save_knowledge: kind \"article\", with the tags {tags} besides its topics, excerpt and imagePrompt in English, no proposals. Do not change files.",
      "skill": "🎬 R&D · YouTube: make a skill from the article \"{title}\" (id {id}): read it with get_knowledge and use the «youtube-research» skill, action «Skill». Save it with save_knowledge (kind \"skill\", with the tag youtube)."
    },
    "log": {
      "request": "🎬 Article asked: {n} video(s) of \"{playlist}\"",
      "skill": "🎬 Skill asked from the article \"{title}\""
    },
    "react": {
      "request": "On it: \"{text}\", {n} video(s)",
      "loaded": "🎞 Loaded {n} transcript(s) of \"{text}\"",
      "article": "📰 The article \"{text}\" is ready",
      "skill": "🧩 Skill ready: \"{text}\"",
      "skillAsk": "Making a skill from \"{text}\""
    },
    "hello": "Hi: I am the YouTube researcher. Ask me for videos about a topic: your playlists, the gallery and the articles are on my desk too.",
    "ui": {
      "title": "🎬 YouTube",
      "titleOf": "🎬 {name} · YouTube",
      "tabs": {
        "search": "🔎 Search",
        "playlists": "🎞 Playlists",
        "gallery": "🗂 Gallery",
        "articles": "📰 Articles"
      },
      "noDept": "The YouTube researcher has no agent yet: pick one of the ones you have installed. She works in a folder of her own; she needs no department.",
      "pickAgent": "Her agent",
      "model": "Model",
      "ownModel": "The agent's model",
      "effort": "Reasoning effort",
      "effortOwn": "The agent's own",
      "agentSave": "Save agent",
      "agentSaved": "Done: saved its model and effort.",
      "loadingAgents": "Looking for installed agents…",
      "noAgents": "No agents installed",
      "useAgent": "Use this agent",
      "agentSet": "Done: she writes with {agent}.",
      "dept": "Writes with {name} ({harness})",
      "notConnected": "Sign in with your YouTube account to see your playlists (private ones too).",
      "needClient": "First, the Google Cloud OAuth app: the path of its JSON file (client_secret_….json).",
      "clientFile": "Google's JSON file (its path)",
      "saveClient": "Save",
      "clientBad": "That file cannot be read, or it is not the Google client JSON.",
      "howTo": "How do I get it?",
      "login": "🔓 Sign in to YouTube",
      "waiting": "Finish signing in on the Google tab; this updates by itself.",
      "connectedNow": "Connected: {channel}.",
      "loginTimeout": "The sign-in did not arrive. Try again.",
      "toSettings": "⚙ › YouTube",
      "topic": "Topic",
      "topicPh": "What do you want videos about?",
      "search": "Search",
      "searching": "Searching…",
      "searchHint": "Write a topic: I look for it in your playlists, you pick the videos you want and make an article, a summary, a post or a skill with them.",
      "searchNone": "I found no videos about “{topic}”. Try other words.",
      "searchNoneMine": "I found no videos about “{topic}” in your playlists. Try other words, or ask me in Contacts: there I search by meaning.",
      "searchSkipped": "I could not read: {names}.",
      "searchAll": "Search all of YouTube",
      "searchMine": "Search my playlists",
      "fromMine": "From your playlists",
      "fromAll": "From all of YouTube",
      "inPlaylist": "in {names}",
      "showHidden": "Show hidden",
      "findVideo": "Find a video…",
      "noMatch": "No video with those words.",
      "moreVideos": "Show more ({n})",
      "chosen": "Chosen: {n}",
      "chooseHint": "Choose the videos",
      "clearChosen": "Clear",
      "askArticle": "✍ Create content",
      "backVideos": "← Videos",
      "newest": "Newest first",
      "oldest": "Oldest first",
      "refresh": "↻ Refresh",
      "hide": "Hide",
      "unhide": "Show",
      "hiddenTag": "hidden",
      "none": "No playlists.",
      "videosN": "{n} videos",
      "back": "← Playlists",
      "close": "Close",
      "states": {
        "yes": "transcript",
        "likely": "captions",
        "unknown": "not checked",
        "no": "no captions"
      },
      "stateHint": {
        "yes": "Its transcript is in the archive (free). Click to read it.",
        "likely": "YouTube says it has captions: they are loaded for free when you ask for the article.",
        "unknown": "Not checked yet: its captions, if any, are loaded for free when you ask for the article.",
        "no": "Checked, and it has no captions: it can only be used by transcribing its audio (paid)."
      },
      "summary": "{yes} with transcript · {likely} with captions · {unknown} not checked · {no} without captions",
      "all": "All",
      "video": "Video",
      "added": "Added",
      "duration": "Duration",
      "state": "Transcript",
      "template": "Template",
      "noTemplate": "No template (only your direction)",
      "presetsGroup": "From the gallery",
      "customGroup": "Mine",
      "target": "Its key conclusions go to",
      "configureLink": "⚙ Configure",
      "retry": "Retry",
      "discard": "Discard",
      "targets": {
        "company": "🏛 The company's standards (on top of every directive)",
        "skill": "🧩 A skill for the agents",
        "office": "📋 The instructions of \"{name}\"",
        "none": "🚫 Nowhere (the article only)"
      },
      "mode": "Articles to write",
      "modeAll": "One article with all {n} videos",
      "modeEach": "One article per video ({n} articles)",
      "prompt": "Your direction (optional)",
      "promptPh": "Tone, audience, length, what to look for… \"For product managers, 1,500 words\"",
      "quote": "{n} video(s) without captions: {min} min of audio to transcribe with \"{tool}\".",
      "quoteCost": "It costs: {cost}",
      "quoteNoTool": "There is no transcription tool (⚙ › Tools › Transcribe).",
      "accept": "I accept transcribing them",
      "generate": "📰 Write it ({n})",
      "pick": "Tick the article's videos",
      "asked": "Given to {name}: the article lands in \"Articles\" when it is done.",
      "transcript": "Transcript",
      "presets": "From the gallery (fixed)",
      "custom": "Mine",
      "duplicate": "Duplicate",
      "edit": "Edit",
      "remove": "Delete",
      "removeAsk": "Delete the template \"{name}\"?",
      "newTpl": "✚ New template",
      "name": "Name",
      "description": "Description",
      "body": "Instructions for the article",
      "save": "Save",
      "cancel": "Cancel",
      "saved": "Saved.",
      "removed": "Deleted.",
      "copyOf": "{name} (copy)",
      "noCustom": "You have no templates yet: duplicate one from the gallery or create one.",
      "sending": "Asking…",
      "writing": "{name} is writing the article",
      "writingHint": "It takes a few minutes. You can close this: I will tell you here and in the office.",
      "writingDone": "📰 Ready: \"{title}\"",
      "openArticle": "📰 Open the article",
      "writingFailed": "The article could not be written: {error}",
      "writingAnswered": "It finished without saving the article in the archive: its answer is on the board.",
      "incorporatedTo": "✔ {n} conclusion(s) incorporated into {where}.",
      "incorporatedThere": "They were already incorporated: nothing was added.",
      "incorporateFailed": "{n} could not be incorporated ({why}).",
      "where": {
        "company": "the company's standards",
        "office": "the instructions of \"{name}\""
      },
      "requests": "Requests",
      "noRequests": "No requests yet.",
      "status": {
        "working": "writing…",
        "answered": "finished without saving the article",
        "done": "ready",
        "failed": "failed",
        "cancelled": "cancelled",
        "unknown": "—"
      },
      "list": "Articles",
      "noArticles": "No articles yet.",
      "conclusions": "Key conclusions",
      "copy": "📋 Copy list",
      "copied": "Copied.",
      "incorporate": "✔ Incorporate",
      "incorporated": "{n} incorporated.",
      "applied": "incorporated",
      "skill": "🧩 Make a skill from this",
      "skillAsked": "Given: the skill lands in the archive.",
      "useAsPrompt": "Use as input for a prompt",
      "inputArticle": "the article",
      "cover": "Cover (for marketing's designer)",
      "articleImages": "{n, plural, one {# image} other {# images}} ready",
      "backList": "← Articles",
      "reqLine": "{n} videos of \"{playlist}\""
    }
  },
  "youtube": {
    "err": {
      "noClient": "there is no OAuth app for YouTube: put the JSON that Google Cloud gives you in ⚙ › YouTube (or DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE)",
      "network": "could not reach YouTube: {error}",
      "timeout": "it did not answer in {s} s",
      "denied": "you did not give access to your YouTube account",
      "google": "Google answered: {error}",
      "state": "that sign-in expired or is not this office's: start it again",
      "noRefresh": "Google gave no lasting access: remove the app's access in your Google account and sign in again",
      "reauth": "your YouTube access is no longer valid: sign in again in ⚙ › YouTube",
      "signIn": "sign in to YouTube first (⚙ › YouTube)",
      "signInOrKey": "to read a playlist, sign in to YouTube (⚙ › YouTube) or set an API key (DEV_TEAM_OFFICE_YOUTUBE_KEY)",
      "notFound": "YouTube did not find it (it is private, deleted or the URL is wrong): {error}",
      "quota": "the YouTube API quota is used up for today: {error}",
      "notPlaylist": "«{ref}» is not a playlist",
      "notVideo": "«{ref}» is not a YouTube video",
      "blocked": "YouTube asks this machine for a captcha (too many requests): try again later",
      "unavailable": "the video {id} is not available (private, deleted or region-locked)",
      "none": "«{title}» has no captions",
      "captions": "could not read its captions: {error}",
      "emptyTrack": "the track came empty",
      "noTopic": "write a topic to search for",
      "longTopic": "the topic is too long: {n} characters at most",
      "search": "YouTube did not answer the search ({error}). Try again in a while.",
      "nothing": "pass a video's or a playlist's URL, or the videos",
      "tooMany": "at most {n} videos at once"
    },
    "page": {
      "title": "Dev Team Office · YouTube",
      "done": "Done: your YouTube account ({channel}) is connected to the office.",
      "close": "You can close this tab."
    }
  },
  "settings": {
    "agent": "Her agent",
    "agentHint": "Pick the agent that writes the articles, its model and its reasoning effort. It is saved once and every request uses it.",
    "agentSave": "Save agent",
    "agentSaved": "Saved: that is how articles are written now.",
    "hint": "Your YouTube account, so R&D's YouTube researcher reads your playlists (also the private ones) and writes articles from their transcripts: click her, in R&D. The office only reads (youtube.readonly); your access is kept in a file of its own next to the database, never in it.",
    "account": "Your account",
    "connected": "Connected: {channel}",
    "notConnected": "Not connected.",
    "needClient": "First the OAuth app (below): YouTube asks for one to sign in.",
    "connect": "🔓 Sign in to YouTube",
    "disconnect": "Disconnect",
    "disconnected": "Disconnected from YouTube.",
    "connectedNow": "Connected: {channel}",
    "keyOn": "There is also an API key (DEV_TEAM_OFFICE_YOUTUBE_KEY): public playlists are read without signing in.",
    "client": "The OAuth app",
    "fromEnv": "From the environment (DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID and _SECRET).",
    "fromFile": "From the JSON file ({type} app).",
    "noClient": "None yet.",
    "file": "Google's JSON file (its path)",
    "fileBad": "That file cannot be read or is not Google's client JSON.",
    "redirect": "The address Google sends you back to (a Desktop app accepts it as it is; a Web app needs it in its «Authorized redirect URIs»):",
    "howTo": "Google Cloud Console › APIs & Services: enable «YouTube Data API v3», create an OAuth client ID (type Desktop app) and download its JSON. Its path goes here: the secret stays in that file.",
    "transcribe": "🎞 Transcribing (the videos without captions)",
    "transcribeHint": "The captions she reads by herself, for free. A video without them needs a tool that turns its audio into text: the office writes how to use it in her departments' folders (tools/youtube.md); it never runs it itself.",
    "presets": { "whisper": "Whisper on this machine (yt-dlp + whisper, free)", "openai": "OpenAI (yt-dlp + its API, paid)" }
  },
  "persona": {
    "title": "YouTube researcher",
    "topic": "Articles from the YouTube playlists",
    "actions": {
      "article": {
        "label": "Article from a playlist…",
        "prompt": "Use the youtube-research skill (action «Article»): an article from the transcripts of this YouTube playlist (load them with import_youtube): "
      }
    }
  },
  "cli": {
    "usage": "Usage: dev-team-office youtube [login | logout | playlists | videos <playlist> | import <url> [--office <id>]]",
    "status": "YouTube: {state}",
    "connected": "signed in as {channel}",
    "not": "not signed in",
    "noClient": "no OAuth app: set DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE (or dev-team-office config youtube.clientFile <file>)",
    "key": "an API key for public playlists",
    "login": "Sign in to Google in your browser: {url}",
    "waiting": "Waiting for the sign-in (Ctrl+C to stop)…",
    "out": "Signed out of YouTube.",
    "imported": "{n} transcript(s) into the archive · {there} already there · {missing} without captions",
    "missing": "  ✖ {title} ({min} min): no captions — R&D transcribes it with ⚙ › Tools › Transcribe"
  },
  "react": {
    "archive": "🎞 {n} transcript(s) of \"{title}\" filed"
  },
  "log": {
    "archive": "🎞 {n} transcript(s) of \"{title}\" into the archive"
  },
  "err": {
    "noDept": "the YouTube researcher has no agent: pick one of the installed ones at her desk or in ⚙ › Plugins"
  }
};
