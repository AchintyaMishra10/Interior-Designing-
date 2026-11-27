import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

export const distPath = fileURLToPath(new URL('../dist/', import.meta.url));
export const scratchPath = fileURLToPath(new URL('../.test-output/', import.meta.url));
mkdirSync(scratchPath, { recursive: true });
