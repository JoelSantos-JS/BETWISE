// Confere se um redesenho mexeu só no visual: compara com a versão guardada no Git.
// node testes/logica.mjs [revisao] arquivo... : lista lógica alterada e, dentro da tela, ações, valores e textos que sumiram.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const ts = createRequire(import.meta.url)('typescript');
let [rev, ...arqs] = process.argv.slice(2);
if (rev.includes('/')) { arqs.unshift(rev); rev = 'HEAD'; }
const VISUAL = new Set(['className', 'size', 'variant', 'aria-hidden', 'strokeWidth', 'style', 'align', 'side', 'sideOffset', 'key']);
const P = ts.createPrinter({ removeComments: true });
function ver(codigo, nome) {
  const sf = ts.createSourceFile(nome, codigo.replace(/\r\n/g, '\n'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const limpo = (n) => P.printNode(ts.EmitHint.Unspecified, n, sf).replace(/\s+/g, ' ').replace(/"/g, "'");
  const partes = new Map(), soma = (t) => t && partes.set(t, (partes.get(t) ?? 0) + 1);
  const ehJsx = (n) => ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n);
  (function anda(n) {
    if (ts.isJsxAttribute(n)) { const a = n.name.getText(sf); if (!VISUAL.has(a)) soma(`${a}=${n.initializer ? limpo(n.initializer) : 'true'}`); }
    if (ts.isJsxText(n)) soma('texto: ' + n.text.replace(/\s+/g, ' ').trim());
    if (ts.isJsxExpression(n) && n.expression && !ts.isJsxAttribute(n.parent) && !temJsx(n)) soma('mostra: ' + limpo(n.expression));
    ts.forEachChild(n, anda);
  })(sf);
  function temJsx(n) { let s = false; (function v(x) { if (ehJsx(x)) s = true; else if (!s) ts.forEachChild(x, v); })(n); return s; }
  const semTela = ts.transform(sf, [(c) => { const v = (n) => ehJsx(n) ? ts.factory.createIdentifier('TELA') : ts.visitEachChild(n, v, c); return (r) => ts.visitNode(r, v); }]).transformed[0];
  const logica = semTela.statements.filter((s) => !ts.isImportDeclaration(s)).map((s) => P.printNode(ts.EmitHint.Unspecified, s, sf)).join('\n').split('\n').map((l) => l.trim().replace(/"/g, "'")).filter(Boolean);
  return { partes, logica };
}
const falta = (a, b) => { const c = new Map(); b.forEach((l) => c.set(l, (c.get(l) ?? 0) + 1)); return a.filter((l) => { const n = c.get(l) ?? 0; if (n) c.set(l, n - 1); return !n; }); };
for (const f of arqs) {
  const a = ver(execFileSync('git', ['show', `${rev}:${f}`], { encoding: 'utf8', maxBuffer: 5e7 }), f), b = ver(fs.readFileSync(f, 'utf8'), f);
  const tirou = falta(a.logica, b.logica), pos = falta(b.logica, a.logica), sumiu = [...a.partes.keys()].filter((k) => !b.partes.has(k));
  console.log(`\n## ${f}: ${tirou.length + pos.length} linhas de lógica diferentes, ${sumiu.length} itens de tela sumiram`);
  for (const l of tirou) console.log('  - ' + l.slice(0, 200)); for (const l of pos) console.log('  + ' + l.slice(0, 200)); for (const s of sumiu) console.log('  ? ' + s.slice(0, 200));
}
