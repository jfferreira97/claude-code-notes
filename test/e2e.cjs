// End-to-end check, all of it at once:  node test/e2e.cjs
const { spawn } = require('child_process');
const path = require('path');
for (const f of ['notes.cjs', 'groups.cjs', 'page.cjs']) spawn(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit' }).on('exit', (c) => { if (c) process.exitCode = 1; });
