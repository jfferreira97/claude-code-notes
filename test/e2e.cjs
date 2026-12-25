// End-to-end check, all of it, one file after another (each opens a Chrome: together they need several GB):  node test/e2e.cjs
const { spawnSync } = require('child_process');
const path = require('path');
for (const f of ['groups.cjs', 'forks.cjs', 'notes.cjs', 'page.cjs', 'status.cjs', 'app.cjs', 'same.cjs', 'hold.cjs', 'cancel.cjs', 'later.cjs', 'words.cjs']) if (spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit' }).status) process.exitCode = 1;
