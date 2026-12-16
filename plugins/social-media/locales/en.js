// The social-media plugin's texts (English), under plugins.social-media.
export default {
  persona: { title: 'Community manager', topic: 'Social media with the tool you pick' },
  settings: { hint: 'What he publishes with. His skill says how to write for each network; this tool, with what. The office writes how to use it in his departments\' folders (tools/social-media.md), with the MCP server and the permissions it needs; it never publishes itself. By default a post is a draft or goes to the queue.' },
  presets: { 'buffer-claude': "Buffer (your Claude account's connector)", buffer: 'Buffer (MCP, with its own sign-in)' },
  channels: { title: 'Your networks' },
  when: { queue: "to the queue (each channel's next slot)", schedule: "scheduled for {at} (UTC: convert it to the account's time zone, with the tool's own scheduling, never to the queue)", now: 'right now', draft: 'as a draft (an idea), not published' },
  publish: { queue: 'Queued on {names}', schedule: 'Scheduled on {names} for {at}', now: 'Publish now on {names}', draft: 'Draft for {names}' },
  brief: {
    channels: 'Use the social-media skill ("Channels" action): list the connected channels of the publishing tool (tools/social-media.md): get_account and list_channels. Do not publish or change anything. Deliver them with deliver_work, with data: { channels: [{ id, service, name }] } (service: linkedin, instagram, x, facebook, threads, tiktok, youtube…).',
    publish: 'Use the social-media skill ("Publish" action): publish the post "{title}" (below) with the tool in tools/social-media.md, {when}, on these channels and only on them:',
    images: 'With these images (upload them with the tool and attach them):', noImages: 'No images.',
    published: "Each network's copy is the post's; if a channel has none of its own, adapt the closest one to its length and tone. Deliver with deliver_work what each channel got: data: { published: [{ channel, status, url }] }.",
  },
  err: {
    noTool: 'He has nothing to publish with yet: pick his tool in ⚙ › Plugins › Community manager (Buffer).', noChannels: 'Tick at least one network.',
    unknownChannel: 'I do not know the channel {id}: read your networks again', at: 'Pick a future date and time (at least 2 minutes ahead and within a year).', when: 'when is one of: {list}', noneRead: 'His agent brought no networks.',
  },
  ui: {
    where: 'Publish on your networks', reading: 'Reading your networks in Buffer…', unread: 'He has not read your networks yet: his agent asks your tool for them (it publishes nothing).',
    read: 'See my networks', reread: 'Read them again', readAt: 'Read at {at}.', when: 'When', publish: 'Publish',
    whenOpt: { queue: 'To the queue', schedule: 'Schedule', now: 'Now', draft: 'Draft' }, at: 'Date and time', tipNets: 'His networks', tipNone: 'Has not read his networks yet', tipReading: 'Reading his networks…', nowAsk: 'Publish now on {names}?', sent: 'Publishing on {names}: you will see it below.', setup: 'Pick his tool',
  },
};
