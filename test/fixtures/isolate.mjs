// Loaded before every test file (`npm test`): a test run started from inside an agent's session inherits
// that session's way to the real office (DEV_TEAM_OFFICE_SOCKET wins over a test's DEV_TEAM_OFFICE_URL) and
// to the user's herdr. Both are dropped, so no test ever reports to or drives the user's real setup.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

for (const key of Object.keys(process.env)) {
  if (key.startsWith('DEV_TEAM_OFFICE_') || key.startsWith('HERDR_')) delete process.env[key];
}

// A test that forgets its database (or misspells the option) opens the default one, which is under the home folder: here
// that is an empty one of its own, never the user's. The skills of the characters are written beside it, so they are safe too.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-test-home-'));
process.env.HOME = process.env.USERPROFILE = home;
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));
