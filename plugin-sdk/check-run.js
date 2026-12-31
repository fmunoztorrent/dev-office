// Checks one plugin's folder and prints the result as JSON. It is a program of its own so that the office can run it apart,
// without permission to write or to start anything (server/workshop.js): checking a plugin loads its code.
//   node plugin-sdk/check-run.js <folder>
import { checkPlugin } from './index.js';

console.log(JSON.stringify(await checkPlugin(process.argv[2])));
