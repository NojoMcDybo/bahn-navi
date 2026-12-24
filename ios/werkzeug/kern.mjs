// Packt die gemeinsamen Module zu einer Datei für JavaScriptCore: node ios/werkzeug/kern.mjs
// JavaScriptCore kennt kein import. Deshalb wird jedes Modul zu einer Funktion, die ihre Ausfuhren zurückgibt.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const hier = (p) => fileURLToPath(new URL(p, import.meta.url));
export function packen() {
  const modul = (name, pfad) => {
    let namen = [];
    const text = readFileSync(hier(pfad), 'utf8').replace(/\r\n/g, '\n')
      .replace(/^import \{([^}]+)\} from '(?:.*\/)?(\w+)\.js';$/gm, (_, was, von) => `const {${was.replace(/ as /g, ': ')}} = m_${von};`)
      .replace(/^export \{([^}]+)\};$/gm, (_, was) => { namen.push(...was.split(',').map((x) => x.trim())); return ''; })
      .replace(/^export (const|function) (\w+)/gm, (_, art, n) => { namen.push(n); return `${art} ${n}`; });
    const rest = text.match(/^(import|export)\b.*$/m); if (rest) throw new Error(`${name}: nicht verstanden: ${rest[0]}`);
    // Weitere Namen derselben Zeile: export const A = 1, B = 2;
    for (const [, zeile] of readFileSync(hier(pfad), 'utf8').matchAll(/^export const (.+)$/gm)) for (const [, n] of zeile.matchAll(/, ([A-Z][A-Z_]*) = /g)) if (!namen.includes(n)) namen.push(n);
    return `const m_${name} = (() => {\n${text}\nreturn { ${namen.join(', ')} };\n})();\n`;
  };
  return `// Erzeugt mit: node ios/werkzeug/kern.mjs. Nicht von Hand ändern.\n'use strict';\n${modul('kern', '../../kern.js')}${modul('fahrkarte', '../../fahrkarte.js')}${modul('naechster', '../../naechster.js')}${modul('zugarten', '../../zugarten.js')}${modul('zeichnung', '../../zeichnung.js')}${modul('sbahn', '../../sbahn.js')}${modul('begleiten', './begleiten.js')}${modul('widgets', './widgets.js')}${modul('bruecke', './bruecke.js')}var ruf = (name, text) => JSON.stringify(m_bruecke[name](...JSON.parse(text)) ?? null);\n`;
}
export const ZIEL = hier('../BahnNavi/kern.js');
if (process.argv[1] === fileURLToPath(import.meta.url)) { writeFileSync(ZIEL, packen()); console.log('kern.js geschrieben'); }
