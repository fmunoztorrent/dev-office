// The product-owner plugin's texts (English), under plugins.product-owner.
export default {
  persona: { title: 'Head of product', topic: 'Your products, each one with its PO' },
  poOf: 'PO of {product}',
  said: "I passed it to {name}'s agent.",
  asked: 'Let me see…', answered: 'I answered you.', unanswered: 'I could not answer you.',
  ask: {
    intro: 'You are {po}, the product owner of {product}. Answer the question, reading the project folder if you need to. Do not change files or do work: reply with your answer only, short and clear, in the language of the question.',
    before: 'What you already talked about:', now: 'Question:', you: 'User', po: 'PO',
    context: 'Context, only in case the request is about this (the last thing we talked about):', contextOf: 'What was answered when we talked about it, as context:',
  },
  log: { asked: 'You asked {po} about {name}', added: 'New product: {name} ({agent}), with {po} as its PO', sent: "{po} passed a request to {name}'s agent", ask: 'The head of product asked the manager about: {text}' },
  err: {
    path: "Write the product folder's full path.", noDir: 'I cannot find the folder {path}.', harness: 'The agent is one of: {list}.',
    unknown: 'That product is gone.', empty: 'Write what you need.', busy: '{po} is still answering your previous question.', cut: 'The office closed before the answer came. Ask again.', impact: 'The impact of what you asked could not be measured.',
  },
  ui: {
    title: 'Your products · {name}', poTitle: '{name} · PO of {product}',
    hint: "Each product is a folder, the agent that works there and its PO, who has her desk in the office. Click a product (or its PO) to ask for something: it goes straight to its agent, as it is, without the manager's review.",
    poHint: "Ask {name} something and she answers here, without a task. Ask for work and it goes straight to {product}'s agent as a task, without the manager's review.",
    thinking: 'Finding the answer…', failed: 'The answer did not come: {error}', task: 'Sent as a task', makeTask: 'Make it a task', deciding: 'Seeing whether it is a question or work…', talk: 'Conversation with {name}',
    none: 'You have no products yet: add the first one with its folder and its agent.',
    live: 'session open', gone: 'The folder is gone.', notInstalled: '{agent} is not installed on this machine.',
    open: 'Ask {name} for something', all: 'Every product',
    remove: 'Remove the product', removeAsk: 'Remove {name}? {po} leaves the office; the project stays registered.',
    placeholder: 'Ask something or hand over work', fresh: 'In a new session', send: 'Send', empty: 'Write what you need.', sent: "On its way to {name}'s agent.",
    askTitle: 'Ask the head of product', askHint: 'What you ask {name} is taken to the manager so they can talk it over, and its impact on the architecture opens on the map.',
    askPh: 'What do you need? (e.g. add payments to the shop)', askSend: 'Talk to the manager', askSent: 'Seen with the manager: the impact on the architecture is on the map.',
    askSaid: '{text}', askReply: 'Let us look at the architecture map: this is what it touches.',
    new: 'Add a product', name: 'Name', namePh: 'My website', folder: 'Folder', agent: 'Worked by', po: 'Its PO', poPh: 'A name (optional)', add: 'Add', missing: 'not installed',
  },
};
