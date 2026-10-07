import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicRoot = path.join(projectRoot, '.generated-public');

await rm(publicRoot, { recursive: true, force: true });
await mkdir(publicRoot, { recursive: true });

await Promise.all([
  cp(path.join(projectRoot, 'src', 'icon'), path.join(publicRoot, 'icon'), { recursive: true }),
  cp(path.join(projectRoot, 'src', 'locale'), path.join(publicRoot, '_locales'), { recursive: true }),
  cp(path.join(projectRoot, 'src', 'initialBackground.js'), path.join(publicRoot, 'initialBackground.js'))
]);
