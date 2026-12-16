// The product-owner plugin's texts (English), under plugins.product-owner.
export default {
  persona: { title: 'Head of product', topic: 'Your products, each one with its PO' },
  poOf: 'PO of {product}',
  said: "I passed it to {name}'s agent.",
  log: { added: 'New product: {name} ({agent}), with {po} as its PO', sent: "{po} passed a request to {name}'s agent" },
  err: {
    path: "Write the product folder's full path.", noDir: 'I cannot find the folder {path}.', harness: 'The agent is one of: {list}.',
    unknown: 'That product is gone.', empty: 'Write what you need.',
  },
  ui: {
    title: 'Your products · {name}', poTitle: '{name} · PO of {product}',
    hint: "Each product is a folder, the agent that works there and its PO, who has her desk in the office. Click a product (or its PO) to ask for something: it goes straight to its agent, as it is, without the manager's review.",
    poHint: "What you write to {name} goes straight to {product}'s agent, as it is, without the manager's review: it goes on in its open session there, or starts one.",
    none: 'You have no products yet: add the first one with its folder and its agent.',
    live: 'session open', gone: 'The folder is gone.', notInstalled: '{agent} is not installed on this machine.',
    open: 'Ask {name} for something', all: 'Every product',
    remove: 'Remove the product', removeAsk: 'Remove {name}? {po} leaves the office; the project stays registered.',
    placeholder: 'What does this product need?', fresh: 'In a new session', send: 'Send', empty: 'Write what you need.', sent: "On its way to {name}'s agent.",
    new: 'Add a product', name: 'Name', namePh: 'My website', folder: 'Folder', agent: 'Worked by', po: 'Its PO', poPh: 'A name (optional)', add: 'Add', missing: 'not installed',
  },
};
