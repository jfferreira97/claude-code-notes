// The one place that says which kinds of notes there are, their colours, and every word the person reads, in two languages.
// The extension, the phone page and the server read it as it is; test/words.cjs keeps the README and the mod in step with it.
var ccnWords = (() => {
  // The colour says whose turn it is. In the order of the list: `place` 0 is on top. `open`: not over yet, so what comes after waits.
  const mix = (c) => `color-mix(in srgb,${c} 78%,var(--fg))`;
  const YOU = 'var(--warn)', LOOK = 'color-mix(in srgb,#8a5cf6 74%,var(--fg))', NOW = 'var(--accent)', ITSELF = mix('#14a89b'), KEPT = mix('#e0609f'), OFF = 'var(--fg2)';
  const kinds = {
    question: { colour: YOU, name: 'amber', place: 0, open: true, says: 'stopped until you answer' },
    see: { colour: LOOK, name: 'violet', place: 1, says: 'went on, check when you can' },
    done: { colour: 'var(--good)', name: 'green', place: 1, says: 'done ✓' },
    notdone: { colour: 'var(--bad)', name: 'red', place: 1, says: 'not done' },
    cancelled: { colour: OFF, name: 'grey', place: 1, says: 'cancelled' }, // on the server a note that is not done, with who called it off
    working: { colour: NOW, name: 'blue', place: 2, open: true, says: 'working on it' },
    waiting: { colour: ITSELF, name: 'teal', place: 3, open: true, says: 'waits until {0}, then goes on by itself' },
    received: { colour: ITSELF, name: 'teal', place: 3, open: true, says: 'in the queue' },
    sent: { colour: ITSELF, name: 'teal', place: 3, open: true, says: 'sent' },
    kept: { colour: KEPT, name: 'pink', place: 4, says: 'not assigned' }, // written down, nobody has it
  };
  const css = `li{--c:${KEPT}}` + Object.entries(kinds).filter(([k]) => k !== 'kept').map(([k, v]) => `li.${k === 'see' ? 'see' : 'to-' + k}{--c:${v.colour}}`).join('') + `li.see.sure{--c:var(--good)}li.to-waiting.late{--c:${YOU}}`;

  const pt = {
    // a note
    'stopped until you answer': 'precisa da tua resposta', ', {0} to go': ', faltam {0}', 'went on, check when you can': 'avançou sem ti, vê quando puderes', 'you agreed ✓': 'concordaste ✓',
    'done ✓': 'feita ✓', 'not done': 'não foi feita', 'working on it': 'a trabalhar nela', 'waits until {0}, then goes on by itself': 'espera até {0} e segue sozinha', 'late since {0}': 'atrasada desde {0}', ', the session is offline': ', a sessão está desligada',
    'cancelled': 'cancelada', 'cancelling, its session answers in a moment': 'a cancelar, a sessão já responde', 'cancelled, the session answers when it is back': 'cancelada, a sessão responde quando voltar',
    'What for:': 'Para quê:', 'Decided:': 'Decidido:', 'Plan:': 'Plano:', 'Show the plan': 'Ver o plano', 'Hide the plan': 'Esconder o plano',
    'Cancel what was set for {0}?': 'Cancelar o que está marcado para {0}?', 'The session says what is given up, and asks you first if it matters.': 'A sessão diz-te o que se perde e, se for importante, pergunta antes.', 'Why? (you can leave it empty)': 'Porquê? (podes deixar vazio)',
    'Cancel it': 'Cancelar', 'Keep it': 'Manter', 'Cancel…': 'Cancelar…', 'Not started either: {0}': 'Também não começa: {0}', 'you: cancel it': 'tu: cancela',
    'Not started: it waited for #{0}, which was cancelled.': 'Não começou: esperava pela #{0}, que foi cancelada.', 'Cancelled': 'Cancelado',
    'in the queue': 'na fila', 'in the queue, {0} before it': 'na fila, {0} à frente', 'sent': 'enviada', 'waiting, the session is offline': 'na fila, a sessão está desligada', 'waiting until #{0} is done': 'espera que a #{0} acabe',
    'opening the fork…': 'a abrir o fork…', 'not assigned': 'guardada', 'fork of {0}': 'fork de {0}', 'Shows the note it waits for': 'Mostra a nota por que espera', 'Open this conversation': 'Abrir esta conversa',
    'Show {0} earlier': 'Ver anteriores ({0})', 'Hide earlier': 'Esconder anteriores', 'Checked:': 'Verificado:', 'you': 'tu', 'you: ': 'tu: ',
    'Answer, Enter sends': 'Responde, Enter envia', 'Reply': 'Responder', 'Change': 'Mudar', 'Agree': 'Concordo', 'If not, write': 'Se não, escreve', 'Or write': 'Ou escreve', 'Your answer': 'A tua resposta', 'Send': 'Enviar',
    'Show more': 'Ver mais', 'Show less': 'Ver menos', 'Written in {0}': 'Escrita em {0}', 'Click to copy': 'Clica para copiar',
    'Double-click to edit. Drag right to send, left to close, up or down to move': 'Duplo clique para editar. Arrasta para a direita para enviar, para a esquerda para fechar, para cima ou para baixo para mudar de lugar',
    'Close?': 'Fechar?', 'Yes': 'Sim', 'No': 'Não', 'Close': 'Fechar', 'Close this note': 'Fechar esta nota',
    'Send again, or to another session': 'Enviar outra vez, ou para outra sessão', 'Send to a session': 'Enviar para uma sessão', 'Send this note to a session': 'Enviar esta nota para uma sessão', 'Send what is written to a session': 'Enviar o que está escrito para uma sessão',
    '(interrupted before it finished)': '(interrompida antes de acabar)', '(the turn ended with an error)': '(parou com um erro)',
    '(It stopped an hour ago without saying whether this is done. Write here to have it go on.)': '(Parou há uma hora sem dizer se isto está feito. Escreve aqui para continuar.)',
    'Not started: it waited for #{0}, which was not done.': 'Não começou: esperava pela #{0}, que não foi feita.', 'Not started: it waited for #{0}, which was closed before it was done.': 'Não começou: esperava pela #{0}, que foi fechada antes de estar feita.',
    'The fork did not open: {0}': 'O fork não abriu: {0}', 'The fork was closed before it finished this.': 'O fork foi fechado antes de acabar isto.', 'The notes server stopped while the fork was opening.': 'O servidor das notas parou enquanto o fork abria.',
    // the card
    'Notes': 'Notas', '{0} waiting for you': '{0} à tua espera', 'No notes yet.': 'Ainda não há notas.', 'Loading…': 'A carregar…', 'Closed: {0}': 'Fechada: {0}', 'Undo': 'Desfazer', 'Add a note': 'Escreve uma nota', 'Enter saves, Shift+Enter makes a new line': 'Enter guarda, Shift+Enter faz uma linha nova', 'Keep it for later: nobody works on it until you send it': 'Fica para mais tarde: ninguém lhe pega até a enviares',
    'Dictate': 'Ditar', 'Listening… click to stop': 'A ouvir… clica para parar', 'Dictation language': 'Língua do ditado', 'Dictation needs Chrome speech recognition': 'Para ditar é preciso o reconhecimento de voz do Chrome', 'Microphone blocked for claude.ai (site settings)': 'Microfone bloqueado para o claude.ai (definições do site)',
    'Drag to make room': 'Arrasta para dar espaço', 'Drag to a side panel, or anywhere': 'Arrasta para um painel ao lado, ou para onde quiseres', 'Show the notes': 'Mostrar as notas', 'Fold the notes': 'Dobrar as notas', 'Where the notes are': 'Onde ficam as notas', 'Minimize': 'Minimizar',
    'Left panel': 'Painel da esquerda', 'Right panel': 'Painel da direita', 'Floating': 'Solta', 'Resize activity panel': 'Mudar a largura do painel', 'Hide this': 'Esconder isto',
    'Notes of this session: click to open, drag to move or to a side panel': 'Notas desta sessão: clica para abrir, arrasta para mudar de sítio',
    'claude.ai changed its page: open the notes to see what may not work': 'O claude.ai mudou a página: abre as notas para ver o que pode falhar', 'claude.ai changed its page. These may not work: {0}.': 'O claude.ai mudou a página. Isto pode falhar: {0}.',
    'the notes in the session list': 'as notas na lista de sessões', 'the notes in the panel on the right': 'as notas no painel da direita', 'dragging the activity panel wider': 'alargar o painel de atividade', 'the colours of the notes': 'as cores das notas',
    'session groups': 'os grupos de sessões', 'what each session is doing, under its name': 'o que cada sessão está a fazer, por baixo do nome', 'the button to group sessions': 'o botão de agrupar sessões', 'what the symbols of the sessions mean': 'o que querem dizer os símbolos das sessões', 'the short menu of a thread': 'o menu curto de uma thread',
    'Not sent. Notes server: {0}': 'Não foi enviado. Servidor das notas: {0}', 'Notes server: {0}': 'Servidor das notas: {0}', 'Set the notes server: click the extension icon.': 'Falta o servidor das notas: clica no ícone da extensão.',
    'no answer': 'sem resposta', 'no answer (is Tailscale on?)': 'sem resposta (o Tailscale está ligado?)', 'extension reloaded, refresh the page': 'a extensão foi atualizada, recarrega a página',
    // sending
    'This session': 'Esta sessão', 'this one': 'esta', 'master': 'master', 'online': 'ligada', 'offline: it gets the note when it is back': 'desligada: recebe a nota quando voltar', '; its conversation is {0} tokens long': '; a conversa dela tem {0} tokens',
    'Send, and start working on it': 'Enviar, e começar já', 'In a new fork…': 'Num fork novo…', 'This is a long one. A fork does it apart, and the session stays light.': 'Esta é comprida. Um fork trata dela à parte, e a sessão fica leve.', 'Group sessions…': 'Agrupar sessões…',
    'Only after the one before is done': 'Só depois de a anterior estar feita', 'If the one before it is not done, this one is not started': 'Se a anterior não for feita, esta não começa', 'A fork starts right away': 'Um fork começa logo',
    'Open a fork': 'Abrir um fork', 'Fork of': 'Fork de', 'of {0}': 'de {0}', 'Open and send': 'Abrir e enviar', 'Open fork': 'Abrir fork', 'Cancel': 'Cancelar', 'Not opened: {0}': 'Não abriu: {0}',
    'A new conversation under {0}, on the same files.': 'Uma conversa nova por baixo de {0}, nos mesmos ficheiros.', 'It starts from the sheet, written {0}, not from the whole conversation.': 'Começa pela folha, escrita {0}, e não pela conversa toda.', 'There is no sheet yet, so it will only know the project’s own files.': 'Ainda não há folha, por isso só conhece os ficheiros do projeto.',
    'just now': 'agora mesmo', '{0} min ago': 'há {0} min', '{0} h ago': 'há {0} h', '{0} days ago': 'há {0} dias',
    // under the name of a session
    'Waiting for you': 'À tua espera', 'Opening': 'A abrir', 'Offline': 'Desligada', '{0} note waiting': '{0} nota à espera', '{0} notes waiting': '{0} notas à espera', 'Working': 'A trabalhar', ', {0} next': ', mais {0} a seguir',
    'Out of usage': 'Sem uso disponível', ', back {0}': ', volta às {0}', 'Went on without you': 'Avançou sem ti', '{0} to check': '{0} para ver', 'Done': 'Feito', 'Not done': 'Não feito', 'another session': 'outra sessão',
    // groups
    'Hide the {0} threads of {1}': 'Esconder as {0} threads de {1}', 'Show the {0} threads of {1}': 'Mostrar as {0} threads de {1}', 'Hide the 1 thread of {1}': 'Esconder a thread de {1}', 'Show the 1 thread of {1}': 'Mostrar a thread de {1}',
    'Group sessions': 'Agrupar sessões', 'Set the notes server first: click the extension icon.': 'Falta o servidor das notas: clica no ícone da extensão.', 'Not saved. Notes server: {0}': 'Não ficou guardado. Servidor das notas: {0}',
    'Pick the sessions that go together.': 'Escolhe as sessões que ficam juntas.', 'The first one is the master.': 'A primeira é a master.', 'is the master. Now pick its threads.': 'é a master. Agora escolhe as threads.', 'with {0} thread': 'com {0} thread', 'with {0} threads': 'com {0} threads',
    'Save': 'Guardar', 'Group': 'Agrupar', 'Edit group': 'Editar grupo', 'Ungroup': 'Desfazer grupo', 'New group': 'Grupo novo',
    'Claude is working in it now.': 'O Claude está a trabalhar nela agora.', 'It stopped on an error. Open it to see which.': 'Parou com um erro. Abre-a para ver qual.', 'Nothing running. Its computer is on, ready for a message.': 'Nada a correr. O computador dela está ligado, pronto para uma mensagem.', 'The computer it runs on is not connected.': 'O computador onde corre não está ligado.',
    // the phone page
    'Sessions': 'Sessões', 'New session in Claude': 'Sessão nova no Claude', 'Refresh': 'Atualizar', 'Open {0} in Claude': 'Abrir {0} no Claude', 'No sessions yet.': 'Ainda não há sessões.', 'The notes server gives no answer. Is Tailscale on?': 'O servidor das notas não responde. O Tailscale está ligado?',
    'now': 'agora', 'offline': 'desligada', 'Nothing opened?': 'Não abriu nada?', 'Open on claude.ai': 'Abrir no claude.ai', 'Notes server token': 'Token do servidor das notas',
  };
  // The server says which language (NOTES_LANG), so every page speaks the same one; the last one said is kept for the next visit.
  const KEY = 'ccn-lang', kept = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  let lang = kept() === 'pt' ? 'pt' : 'en';
  const T = (en, ...v) => ((lang === 'pt' && Object.hasOwn(pt, en) ? pt[en] : en)).replace(/\{(\d)\}/g, (all, i) => (v[i] ?? all));
  return {
    kinds, css, pt, T,
    // what a session or the server wrote in a note by itself, not in anybody's words
    said: (text) => { const m = lang === 'pt' && text.match(/^(Not started: it waited for #)(\w+)(, .*)$/); return m ? T(m[1] + '{0}' + m[3], m[2]) : text.startsWith('The fork did not open: ') ? T('The fork did not open: {0}', text.slice(23)) : T(text); },
    get lang() { return lang; }, get locale() { return lang === 'pt' ? 'pt-PT' : undefined; },
    set(l) { const next = l === 'pt' ? 'pt' : 'en', other = next !== lang; lang = next; try { localStorage.setItem(KEY, next); } catch { /* the server has none */ } return other; },
  };
})();
