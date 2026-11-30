import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function runProbe({ mobile = false, probe = 'tools/probes/sky-probe.js', still = true, size = null } = {}) {
  try {
    const res = await fetch('http://localhost:5190/');
    if (!res.ok) throw new Error(String(res.status));
  } catch {
    throw new Error('Start the site first: node tools/serve.mjs 5190');
  }
  const args = [
    'tools/shoot.mjs', '--at', 'top', '--wait', '1000',
    '--url', `http://localhost:5190/?skip${still ? '&still' : ''}&debug`,
    '--eval', probe,
    '--out', join(tmpdir(), `${probe.split('/').pop().replace('.js', '')}${mobile ? '-phone' : ''}${size ? `-${size.join('x')}` : ''}`),
  ];
  if (mobile) args.push('--mobile');
  if (size) args.push('--w', String(size[0]), '--h', String(size[1]));
  const { code, text } = await new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { cwd: root });
    let text = '';
    child.stdout.on('data', (d) => { text += d; });
    child.stderr.on('data', (d) => { text += d; });
    child.on('error', fail);
    child.on('close', (c) => done({ code: c, text }));
  });
  const start = text.indexOf('\n{\n');
  const end = start < 0 ? -1 : text.indexOf('\n}', start + 1);
  if (start < 0 || end < 0) throw new Error(`No probe result in the harness output (exit ${code}):\n${text.slice(-1500)}`);
  const result = JSON.parse(text.slice(start + 1, end + 2));
  result.harness = { exit: code, problems: text.slice(end + 2).trim().slice(0, 1500) };
  return result;
}
