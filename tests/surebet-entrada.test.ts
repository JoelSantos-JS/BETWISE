import assert from "node:assert/strict";
import test from "node:test";

import { calcularEntrada, lucrosPorCenario } from "../src/components/odds/formatacao";

const odds = [2.1, 3.9, 4.6];
const S = odds.reduce((s, o) => s + 1 / o, 0);
const pernas = (["1", "X", "2"] as const).map((resultado, i) => ({ resultado, odd: odds[i], fracao: 1 / odds[i] / S }));

test("total em centavos: a soma das pernas é o total digitado", () => {
  const c = calcularEntrada(pernas, 1000, "total", 0.01);
  assert.equal(c.apostado, 1000);
  assert.ok(Math.abs(c.lucroMinimo - 1000 * (1 / S - 1)) < 0.05);
});

test("arredondar para R$ 5 refaz o total e o lucro com os valores de verdade", () => {
  const c = calcularEntrada(pernas, 1000, "total", 5);
  assert.ok(c.valores.every((v) => v % 5 === 0));
  assert.equal(c.apostado, c.valores.reduce((a, b) => a + b, 0));
  assert.equal(c.lucroMinimo.toFixed(4), Math.min(...odds.map((o, i) => o * c.valores[i] - c.apostado)).toFixed(4));
});

test("valor travado numa perna: ela fica exata e as outras acompanham", () => {
  const c = calcularEntrada(pernas, 137.5, "2", 1);
  assert.equal(c.valores[2], 137.5);
  assert.ok(Math.abs(c.valores[0] - (137.5 * 4.6) / 2.1) <= 0.5);
});

test("entrada pequena com arredondamento grande não zera nenhuma perna", () => {
  assert.deepEqual(calcularEntrada(pernas, 10, "total", 10).valores.map((v) => v > 0), [true, true, true]);
});

test("duplo green soma as duas pernas que pagam menos", () => {
  const c = calcularEntrada(pernas, 100, "total", 0.01);
  const r = odds.map((o, i) => o * c.valores[i]).sort((a, b) => a - b);
  assert.ok(Math.abs(c.lucroDuplo - (r[0] + r[1] - 100)) < 1e-9);
});

test("intervalo: o lucro de cada faixa usa os valores arredondados, e a linha exata devolve", () => {
  const dois = [{ resultado: "1" as const, odd: 1.9, fracao: 0.5 }, { resultado: "2" as const, odd: 1.9, fracao: 0.5 }];
  const c = calcularEntrada(dois, 1010, "total", 10);
  const faixas = [[0, 1.9], [1, 1.9], [1.9, 1.9], [1.9, 0]].map((retornos) => ({ retornos }));
  const [a, b] = c.valores;
  assert.deepEqual(lucrosPorCenario(faixas, c.valores), [b * 1.9 - a - b, b * 0.9, (a + b) * 0.9, a * 0.9 - b].map((v) => Math.round(v * 100) / 100));
  assert.equal(calcularEntrada(dois, 300, "1", 0.01).valores[1], 300);
});
