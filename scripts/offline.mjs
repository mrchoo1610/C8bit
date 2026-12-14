import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const files = ['index.html', 'favicon.ico', 'favicon.svg', 'site.webmanifest'];
for (const dir of ['src', 'icons']) {
  for (const file of readdirSync(dir, { recursive: true })) {
    if (/\.(js|css|png)$/.test(file)) files.push(dir + '/' + file.replaceAll('\\', '/'));
  }
}
const hash = createHash('sha256');
for (const file of [...files.sort(), 'sw.js']) {
  const bytes = readFileSync(file);
  hash.update(file).update(/\.(ico|png)$/.test(file) ? bytes : bytes.toString().replaceAll('\r\n', '\n'));
}
writeFileSync('offline.js', 'self.release = "c8bit-' + hash.digest('hex').slice(0,16) + '";\nself.files = ' + JSON.stringify(files, null, 2) + ';\n');
