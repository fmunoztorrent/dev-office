// The community manager's tool: what he publishes with. Its presets and what its placeholders mean, shared by his
// settings page (./index.js) and his server part (../server/index.js). Their notes are for the agent (English).

/** Buffer's MCP server (OAuth: you sign in once from your agent, no key in any file). */
export const BUFFER_MCP = 'https://mcp.buffer.com/mcp';

const BUFFER_TOOLS = 'get_account, list_channels, create_post, upload_asset, create_idea, list_posts, get_aggregated_post_metrics';
const BUFFER_NOTES = 'First get_account (the organization) and list_channels (the channel ids): never guess an id. A post goes to the queue (addToQueue) unless the brief says "now" or gives a time (then schedule it for that time with the tool\'s own scheduling: customScheduled with its dueAt); a draft is an idea (create_idea). Times in the account\'s time zone (get_account gives the current time), never in the past. Upload each image with upload_asset and attach it by its id.';

export const PRESETS = {
  // the connector your Claude account already has (claude.ai › Connectors › Buffer): Claude Code has it signed in
  'buffer-claude': {
    via: 'mcp', name: 'buffer', server: 'claude_ai_Buffer', paid: false, tool: BUFFER_TOOLS,
    notes: `Buffer, the connector of your Claude account (claude.ai Buffer): it is already signed in, nothing to install. Only Claude Code signed in with that account has it. In a session without a terminal (claude -p) its tools come deferred: find them first (ToolSearch, "Buffer") before saying it is not there. ${BUFFER_NOTES}`,
  },
  buffer: {
    via: 'mcp', name: 'buffer', paid: false, url: BUFFER_MCP, tool: BUFFER_TOOLS,
    notes: `Buffer. ${BUFFER_NOTES} If the tools ask to sign in: you sign in once from the agent (Claude Code: \`/mcp\` → buffer).`,
  },
};

/** What the agent reads (tools/social-media.md): the section and its placeholders. */
export const HOWTO = {
  head: 'Publish: post on the social networks',
  vars: {
    text: 'the copy of the post',
    image: 'the path of its image (if any)',
    channels: 'the networks or channels',
    when: '"queue" (default), "now" only when the brief says so, or an ISO date',
  },
  setup: '⚙ › Plugins › Community manager',
};
