// End-to-end check, both halves at once:  node test/e2e.cjs
const { spawn } = require('child_process');
const path = require('path');
for (const f of ['notes.cjs', 'groups.cjs']) spawn(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit' }).on('exit', (c) => { if (c) process.exitCode = 1; });
