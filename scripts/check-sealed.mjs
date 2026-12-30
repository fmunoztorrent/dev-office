#!/usr/bin/env node
// Whether what somebody else asks for is done with nothing of yours, with the Claude Code installed here: the measure the office
// makes by itself (server/sealed-probe.js), told.
//
//   node scripts/check-sealed.mjs        exit 0: nothing gets out

import { which } from '../integrations/common/devteam.mjs';
import { probeSealed } from '../server/sealed-probe.js';
import { sealedArgs } from '../server/sealed.js';

const exe = which('claude');
if (!exe) { console.log('Claude Code is not installed here: nothing to check'); process.exit(0); }
const { ok, why, open, closed } = await probeSealed(exe, sealedArgs('You are Lupe.'));
if (open && closed) {
  console.log(`as usual:  ${open.tools} tools, ${open.found.length} secrets (${open.found.join(', ')})`);
  console.log(`closed:    ${closed.tools} tools, ${closed.found.length} secrets ${closed.found.join(', ')}`);
}
console.log(ok ? '✓ nothing of yours gets to who works for somebody else' : `✗ ${why}`);
process.exitCode = ok ? 0 : 1;
