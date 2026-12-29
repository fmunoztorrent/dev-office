// For a test file whose only thing going on may be a clock the office does not wait for (unref): Node 22 takes that as the
// end and cancels the test that was waiting. This keeps the file awake until its last test ends, and no longer.
import { after } from 'node:test';

const awake = setInterval(() => {}, 1000);
after(() => clearInterval(awake));
