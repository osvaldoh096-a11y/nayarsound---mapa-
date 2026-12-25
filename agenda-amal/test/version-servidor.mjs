// Guarda la huella de Codigo.gs junto con su VERSION_SERVIDOR (después de subir la versión).
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const codigo = fs.readFileSync(new URL('../Codigo.gs', import.meta.url), 'utf8');
const version = Number(/const VERSION_SERVIDOR = (\d+);/.exec(codigo)[1]);
const huella = createHash('sha256').update(codigo.replace(/const VERSION_SERVIDOR = \d+;/, '')).digest('hex');
const archivo = new URL('./version-servidor.json', import.meta.url);
const antes = JSON.parse(fs.readFileSync(archivo, 'utf8'));
if (huella !== antes.huella && version <= antes.version) {
  console.error(`Codigo.gs cambió: sube VERSION_SERVIDOR (ahora ${version}) antes de guardar la huella.`);
  process.exit(1);
}
fs.writeFileSync(archivo, JSON.stringify({ version, huella }, null, 2) + '\n');
console.log('Versión del servidor:', version);
