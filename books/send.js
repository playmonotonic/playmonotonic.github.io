/* Sends a book to the reader over the console's serial port; the lines are described in src/core/usb.h. */
const NZ_PIECE = 156;   /* bytes: 208 characters of base64, the console cuts a message at 251 */
const NZ_AHEAD = 12;    /* pieces on their way at once; the reader keeps 32 lines */

const nzTable = Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
function nzCrc(bytes) { let c = 0xFFFFFFFF; for (const b of bytes) c = nzTable[(c ^ b) & 255] ^ c >>> 8; return ((c ^ 0xFFFFFFFF) >>> 0).toString(16); }
const nz64 = bytes => btoa(String.fromCharCode(...bytes));

/* port: {write(text): Promise, read(ms): Promise<a reply without "NZ> ", or null after ms>} */
async function nzAsk(port, line, ms = 1500, late = /^$/) { /* late: answers to earlier lines that may still come */
  for (let i = 0; i < 4; i++) {
    await port.write(`msg ${line}\n`);
    let r;
    do r = await port.read(ms); while (r !== null && late.test(r));
    if (r !== null) return r;
  }
  throw new Error('silent');
}
/* Resolves to 'done' or 'exists'; throws 'silent', 'stopped' or what the reader said. */
async function nzSend(port, name, bytes, {replace = false, progress = () => {}, stop = () => false, ms = 1500} = {}) {
  let r = await nzAsk(port, `NZB ${bytes.length} ${replace ? 1 : 0} ${nz64(new TextEncoder().encode(name))}`, ms, /^(at [1-9]|hello|stopped|done)/);
  if (r === 'exists') return r;
  if (r !== 'at 0') throw new Error(r);
  let got = 0, sent = 0, back = -1, quiet = 0;
  while (got < bytes.length) {
    if (stop()) { await port.write('msg NZX\n'); throw new Error('stopped'); }
    let out = '';
    while (sent < bytes.length && sent < got + NZ_AHEAD * NZ_PIECE) {
      const p = bytes.subarray(sent, sent + NZ_PIECE);
      out += `msg NZD ${sent} ${nzCrc(p)} ${nz64(p)}\n`;
      sent += p.length;
    }
    if (out) await port.write(out);
    r = await port.read(ms);
    if (r === null) { if (++quiet > 5) throw new Error('silent'); sent = got; back = -1; continue; }
    const at = /^at (\d+)$/.exec(r);
    if (!at) throw new Error(r);
    quiet = 0;
    if (+at[1] > got) { got = +at[1]; if (sent < got) sent = got; back = -1; progress(got); }
    else if (+at[1] === got && back !== got) { back = got; sent = got; } /* one was lost: again from there, but once, the others in the air say the same */
  }
  r = await nzAsk(port, `NZE ${nzCrc(bytes)}`, ms, /^at /);
  if (r !== 'done') throw new Error(r);
  return r;
}
if (typeof module !== 'undefined') module.exports = {nzSend, nzAsk, nzCrc};
