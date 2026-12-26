// Loaded before every test file (`npm test`): a test run started from inside an agent's session inherits
// that session's way to the real office (DEV_TEAM_OFFICE_SOCKET wins over a test's DEV_TEAM_OFFICE_URL) and
// to the user's herdr. Both are dropped, so no test ever reports to or drives the user's real setup.
for (const key of Object.keys(process.env)) {
  if (key.startsWith('DEV_TEAM_OFFICE_') || key.startsWith('HERDR_')) delete process.env[key];
}
