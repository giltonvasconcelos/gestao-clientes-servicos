// testes-calculadoras.mjs — testes executáveis do módulo de calculadoras.
// Uso: node testes-calculadoras.mjs   (a partir desta pasta)
// Imprime PASS/FAIL por caso e sai com código != 0 se algo falhar.
import { CALCULADORAS, TESTES } from './assets/calculadoras.js';

let falhas = 0;
let total = 0;

function registrar(ok, nome, detalhe = '') {
  total += 1;
  if (!ok) falhas += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${nome}${detalhe ? `  — ${detalhe}` : ''}`);
}

// Estrutura: 21 calculadoras, grupos e selos conforme o combinado
registrar(CALCULADORAS.length === 21, 'Total de calculadoras = 21', `${CALCULADORAS.length} encontradas`);
const porGrupo = {};
for (const c of CALCULADORAS) porGrupo[c.grupo] = (porGrupo[c.grupo] || 0) + 1;
registrar(porGrupo['MEI e Simples'] === 5, 'Grupo MEI e Simples = 5', JSON.stringify(porGrupo));
registrar(porGrupo['Impostos e PF'] === 4, 'Grupo Impostos e PF = 4');
registrar(porGrupo['Folha e RH'] === 7, 'Grupo Folha e RH = 7');
registrar(porGrupo['Salário e preço'] === 5, 'Grupo Salário e preço = 5');
registrar(
  CALCULADORAS.filter((c) => c.selo.startsWith('projeção')).map((c) => c.id).join(',') === 'ibs-cbs',
  'Selo de projeção só na calculadora IBS/CBS'
);
registrar(
  CALCULADORAS.every((c) => c.selo === 'conferida em 21/12/2026' || c.id === 'ibs-cbs' || c.id === 'bruto-liquido'),
  'Demais calculadoras com selo "conferida em 21/12/2026" (bruto-liquido: 23/12/2026)'
);
registrar(new Set(CALCULADORAS.map((c) => c.id)).size === 21, 'IDs das calculadoras são únicos');

// Cada calculadora calcula com os valores padrão sem lançar erro e com total finito
for (const calc of CALCULADORAS) {
  const valores = {};
  for (const campo of calc.campos) {
    valores[campo.id] = campo.padrao === '' || campo.padrao == null ? 0 : campo.padrao;
  }
  try {
    const r = calc.calcular(valores);
    const ok = Array.isArray(r.linhas) && r.linhas.length > 0
      && Number.isFinite(r.total.valorNumero)
      && typeof r.total.valorFormatado === 'string' && r.total.valorFormatado.length > 0
      && Array.isArray(r.avisos);
    registrar(ok, `Calculadora "${calc.titulo}" calcula com os padrões`, `total ${r.total.valorFormatado}`);
  } catch (e) {
    registrar(false, `Calculadora "${calc.titulo}" calcula com os padrões`, e.message);
  }
}

// Casos aprovados (valores conferidos)
for (const teste of TESTES) {
  const r = teste.executar();
  registrar(r.ok, r.nome, `esperado ${r.esperado}, obtido ${r.obtido}`);
}

console.log(`\n${total - falhas} de ${total} testes aprovados.`);
if (falhas > 0) {
  console.error(`${falhas} teste(s) FALHARAM.`);
  process.exit(1);
}
console.log('Todos os testes passaram.');
