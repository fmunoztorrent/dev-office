// The scaffold's engine (`dev-team-office engines new`), made in a temporary folder and loaded: the example of an engine
// that is not the base one, for the tests that need another. It draws from the scene and from nothing else.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scaffold } from '../../server/addon-kit.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-engine-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
const { dir } = scaffold('engine', root, 'voxel');
export default (await import(pathToFileURL(path.join(dir, 'client', 'index.js')).href)).default;
