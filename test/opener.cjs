// Stands in for the command that starts and stops sessions (NOTES_FORK_CMD): says what it was asked, and "opens" a session.
const fs = require('fs'), e = process.env;
fs.appendFileSync(e.OPENED, [e.FORK_ACTION, e.FORK_OF, e.FORK_N, e.FORK_NAME, e.FORK_SESSION || ''].join('|') + '\n');
if (e.FORK_ACTION === 'open') setTimeout(() => {
  if (fs.existsSync(e.OPENED + '.fail')) return console.log('error: not enough memory');
  console.log('session_e2eFork' + e.FORK_N);
  setTimeout(() => {}, 4000); // what it started keeps the output open for a while
}, 1200);
