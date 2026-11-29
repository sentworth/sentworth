import { tooOld } from './node-version.js';

// Checked before anything else loads, so an old Node gets one plain line instead of a stack trace.
const old = tooOld(process.versions.node);
if (old) {
  console.error(old);
  process.exitCode = 2;
} else await import('./main.js');
