if (top !== self) throw new Error('framed'); // inside another site's frame the page does nothing: its buttons must not be pressed by a stranger's layout
const T = {
  uk: {other: 'English', title: 'Книжки на Playdate без режиму диска', no: 'Цей браузер не вміє говорити з консоллю. Відкрий сторінку на комп’ютері в Chrome, Edge або Firefox 151 чи новішому.',
    s1: 'З’єднай Playdate з комп’ютером кабелем USB.', s2: 'У Ненажері: Ⓑ «Меню» → «Книжки через USB». На порожній полиці: хрестовина праворуч.', s3: 'Натисни «З’єднати» і вибери Playdate.',
    connect: 'З’єднати', pick: 'Вибрати книжки', drop: 'або перетягни файли сюди: EPUB, FB2, MOBI, TXT, Markdown, HTML', private: 'Книжки йдуть просто в консоль через кабель. В інтернет нічого не надсилається.',
    ready: 'З’єднано', gone: 'З’єднання втрачено', silent: 'Читалка не відповідає. Перевір, чи відкрито «Книжки через USB».', busy: 'Консоль не відкрилася. Може, її тримає інша програма, наприклад Playdate Simulator.',
    done: 'готово', wait: 'у черзі', again: name => `«${name}» вже є на консолі. Замінити?`, kept: 'лишилася стара', 'no space': 'на консолі немає місця', 'no name': 'така назва не підходить', format: 'цей формат не відкривається', failed: 'не вийшло', stop: 'Зупинити', stopped: 'зупинено'},
  en: {other: 'Українська', title: 'Books to your Playdate without Data Disk mode', no: 'This browser cannot talk to the console. Open the page on a computer in Chrome, Edge or Firefox 151 or newer.',
    s1: 'Connect the Playdate to the computer with a USB cable.', s2: 'In Nenazhera: Ⓑ Menu → Books over USB. On an empty shelf: right on the D-pad.', s3: 'Press Connect and choose the Playdate.',
    connect: 'Connect', pick: 'Choose books', drop: 'or drop files here: EPUB, FB2, MOBI, TXT, Markdown, HTML', private: 'The books go straight to the console over the cable. Nothing is sent to the internet.',
    ready: 'Connected', gone: 'The connection is lost', silent: 'The reader does not answer. Check that Books over USB is open.', busy: 'The console could not be opened. Another program may hold it, for example the Playdate Simulator.',
    done: 'done', wait: 'waiting', again: name => `“${name}” is already on the console. Replace it?`, kept: 'the old one stays', 'no space': 'no space on the console', 'no name': 'this name does not work', format: 'this format does not open', failed: 'failed', stop: 'Stop', stopped: 'stopped'},
};
const $ = id => document.getElementById(id);
let lang = navigator.language.startsWith('uk') ? 'uk' : 'en', port = null, queue = [], running = false;
function words() {
  document.documentElement.lang = lang; $('lang').textContent = T[lang].other;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = T[lang][e.dataset.t];
}
$('lang').onclick = () => { lang = lang === 'uk' ? 'en' : 'uk'; words(); };
const say = key => { $('state').textContent = T[lang][key] || ''; };
words();
if (!navigator.serial) { $('no').hidden = false; $('connect').disabled = true; }

async function open() {
  const p = await navigator.serial.requestPort({filters: [{usbVendorId: 0x1331}]});
  try { await p.open({baudRate: 115200, bufferSize: 65536}); } catch { say('busy'); return; }
  const lines = [], writer = p.writable.getWriter();
  let wake = () => {}, rest = '';
  const wire = {
    write: s => writer.write(new TextEncoder().encode(s)),
    read: ms => new Promise(ok => {
      const t = setTimeout(() => { wake = () => {}; ok(null); }, ms);
      wake = () => { if (lines.length) { clearTimeout(t); wake = () => {}; ok(lines.shift()); } };
      wake();
    }),
  };
  (async () => { /* everything the console prints comes here, only our replies are kept */
    const reader = p.readable.getReader(), dec = new TextDecoder();
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        const a = (rest + dec.decode(value, {stream: true})).split(/\r?\n/);
        rest = a.pop();
        for (const s of a) { const i = s.indexOf('NZ> '); if (i >= 0) lines.push(s.slice(i + 4)); }
        wake();
      }
    } catch { /* pulled out */ }
    port = null; $('pick').disabled = true; $('connect').disabled = false; say('gone');
  })();
  await wire.write('\n');
  port = wire; $('connect').disabled = true;
  try { await nzAsk(wire, 'NZ?'); say('ready'); } catch { say('silent'); }
  $('pick').disabled = false;
}
$('connect').onclick = () => open().catch(() => {}); /* the choice was closed */

async function run() {
  if (running) return;
  running = true;
  while (queue.length && port) {
    const {file, li} = queue.shift(), note = li.querySelector('span'), bar = document.createElement('progress'), halt = document.createElement('button');
    let stopped = false;
    halt.className = 'plain'; halt.textContent = T[lang].stop; halt.onclick = () => { stopped = true; };
    note.textContent = ''; li.append(bar, halt);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer()), opt = {progress: n => { bar.value = n / bytes.length; note.textContent = ` ${Math.floor(n * 100 / bytes.length)}%`; }, stop: () => stopped};
      let r = await nzSend(port, file.name, bytes, opt);
      if (r === 'exists') r = confirm(T[lang].again(file.name)) ? await nzSend(port, file.name, bytes, {...opt, replace: true}) : 'kept';
      note.textContent = ': ' + T[lang][r]; if (r === 'done') say('ready');
    } catch (e) {
      const m = e.message.replace(/^no (?!space|name)/, '');
      note.textContent = ': ' + (T[lang][m] && m !== 'silent' ? T[lang][m] : T[lang].failed); if (m === 'silent') say('silent');
    }
    bar.remove(); halt.remove();
  }
  running = false;
}
function add(files) {
  for (const file of files) {
    const li = document.createElement('li'), ok = /\.(epub|fb2|fb2\.zip|mobi|prc|azw|txt|md|markdown|html?|xhtml)$/i.test(file.name);
    li.textContent = file.name; li.append(document.createElement('span')); $('list').append(li);
    li.querySelector('span').textContent = ': ' + T[lang][ok ? 'wait' : 'format'];
    if (ok) queue.push({file, li});
  }
  run();
}
$('pick').onclick = () => $('files').click();
$('files').onchange = e => { add([...e.target.files]); e.target.value = ''; };
$('drop').ondragover = e => { e.preventDefault(); $('drop').className = 'over'; };
$('drop').ondragleave = () => { $('drop').className = ''; };
$('drop').ondrop = e => { e.preventDefault(); $('drop').className = ''; if (port) add([...e.dataTransfer.files]); };
