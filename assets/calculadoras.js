// calculadoras.js — Módulo de calculadoras (parâmetros 2026)
// Site estático, sem build. ES module: importe { CALCULADORAS, renderCalculadoras, TESTES }.
//
// Convenções das funções puras exportadas:
// - inssEmpregado2026(salario)            -> número (R$), arredondado em centavos
// - irrf2026(bruto, deducoesLegais)       -> número (R$), já com a redução da Lei 15.270/2025
// - simplesEfetiva(anexo, rbt12)          -> { anexo, faixa, limiteFaixa, nominal, parcela, efetiva }
//                                            (nominal/efetiva em decimal: 0,0808 = 8,08%)
// - dasMei(atividade, salarioMinimo)      -> número (R$/mês)
// - salarioLiquido / feriasLiquido / decimoTerceiro / rescisao / custoHoraIntermitente
//                                         -> objeto com os componentes em R$ (centavos)
// - fatorR(folha12, receita12)            -> número decimal (0,28 = 28%)

export const PARAMETROS2026 = {
  salarioMinimo: 1621.0,
  tetoInss: 8475.55,
  descontoSimplificadoIrrf: 607.2,
  deducaoDependente: 189.59,
  limiteMei: { 2026: 81000, 2027: 110000, 2028: 140000 },
};

// Portaria MPS/MF nº 13/2026 — INSS progressivo do empregado (2026)
export const TABELA_INSS_2026 = [
  { ate: 1621.0, aliquota: 0.075 },
  { ate: 2902.84, aliquota: 0.09 },
  { ate: 4354.27, aliquota: 0.12 },
  { ate: 8475.55, aliquota: 0.14 },
];

// Tabela mensal do IRRF (2026)
export const TABELA_IRRF_2026 = [
  { ate: 2428.8, aliquota: 0, parcela: 0 },
  { ate: 2826.65, aliquota: 0.075, parcela: 182.16 },
  { ate: 3751.05, aliquota: 0.15, parcela: 394.16 },
  { ate: 4664.68, aliquota: 0.225, parcela: 675.49 },
  { ate: Infinity, aliquota: 0.275, parcela: 908.73 },
];

// LC 123/2006 — faixas do Simples Nacional (RBT12) e anexos I a V
export const FAIXAS_SIMPLES = [180000, 360000, 720000, 1800000, 3600000, 4800000];
export const ANEXOS_SIMPLES = {
  I:   { nominal: [4, 7.3, 9.5, 10.7, 14.3, 19],    parcela: [0, 5940, 13860, 22500, 87300, 378000] },
  II:  { nominal: [4.5, 7.8, 10, 11.2, 14.7, 30],   parcela: [0, 5940, 13860, 22500, 85500, 720000] },
  III: { nominal: [6, 11.2, 13.5, 16, 21, 33],      parcela: [0, 9360, 17640, 35640, 125640, 648000] },
  IV:  { nominal: [4.5, 9, 10.2, 14, 22, 33],       parcela: [0, 8100, 12420, 39780, 183780, 828000] },
  V:   { nominal: [15.5, 18, 19.5, 20.5, 23, 30.5], parcela: [0, 4500, 9900, 17100, 62100, 540000] },
};

const SELO = 'conferida em 21/12/2026';
const SELO_PROJECAO = 'projeção — alíquota de referência em definição';

// ---------- utilidades ----------
export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const fmtBRL = (n) =>
  Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtNum = (n, casas = 2) =>
  Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
// percentual a partir de valor em pontos percentuais (8,08 -> "8,08%")
export const fmtPct = (pontos, casas = 2) => `${fmtNum(pontos, casas)}%`;
// percentual a partir de decimal (0,0808 -> "8,08%")
export const fmtPctDec = (decimal, casas = 2) => fmtPct(Number(decimal || 0) * 100, casas);

function parseNumero(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v == null || v === '') return 0;
  let s = String(v).trim().replace(/R\$|%/g, '').replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

// Lê um campo numérico de `valores`, registrando aviso se negativo (e zerando).
function num(valores, id, avisos, label) {
  const n = parseNumero(valores ? valores[id] : 0);
  if (n < 0) {
    if (avisos) avisos.push(`${label || id}: valor negativo não é aceito — considerado R$ 0,00.`);
    return 0;
  }
  return n;
}
// Percentual travado entre 0 e 100, com aviso.
function pct(valores, id, avisos, label) {
  const n = num(valores, id, avisos, label);
  if (n > 100) {
    if (avisos) avisos.push(`${label || id}: percentual acima de 100% — limitado a 100%.`);
    return 100;
  }
  return n;
}
function sel(valores, id, padrao) {
  const v = valores ? valores[id] : undefined;
  return v === undefined || v === null || v === '' ? padrao : String(v);
}
function avisoSalarioMinimo(salario, avisos, label = 'Salário') {
  if (salario > 0 && salario < PARAMETROS2026.salarioMinimo) {
    avisos.push(
      `${label} abaixo do salário mínimo de ${fmtBRL(PARAMETROS2026.salarioMinimo)} (2026) — cálculo mantido, confira se é jornada parcial ou valor proporcional.`
    );
  }
}
const linha = (label, valor, destaque = false) =>
  destaque ? { label, valor, destaque: true } : { label, valor };
function resultado(linhas, totalLabel, totalNumero, avisos, totalFormatado) {
  const valorNumero = r2(totalNumero);
  return {
    linhas,
    total: { label: totalLabel, valorNumero, valorFormatado: totalFormatado || fmtBRL(valorNumero) },
    avisos: avisos || [],
  };
}

// ---------- funções puras ----------
export function inssDetalhe2026(salario) {
  const base = Math.min(Math.max(parseNumero(salario), 0), PARAMETROS2026.tetoInss);
  const faixas = [];
  let anterior = 0;
  let total = 0;
  for (const f of TABELA_INSS_2026) {
    if (base <= anterior) break;
    const tributado = Math.min(base, f.ate) - anterior;
    const valor = tributado * f.aliquota;
    faixas.push({ de: anterior, ate: f.ate, aliquota: f.aliquota, base: r2(tributado), valor: r2(valor) });
    total += valor;
    anterior = f.ate;
  }
  return { base: r2(base), faixas, total: r2(total) };
}
export function inssEmpregado2026(salario) {
  return inssDetalhe2026(salario).total;
}

export function irrfDetalhe2026(bruto, deducoesLegais = 0) {
  const brutoN = Math.max(parseNumero(bruto), 0);
  const deducoes = Math.max(parseNumero(deducoesLegais), 0);
  const deducaoAplicada = Math.max(deducoes, PARAMETROS2026.descontoSimplificadoIrrf);
  const usouSimplificado = deducoes < PARAMETROS2026.descontoSimplificadoIrrf;
  const base = Math.max(brutoN - deducaoAplicada, 0);
  const faixa = TABELA_IRRF_2026.find((f) => base <= f.ate) || TABELA_IRRF_2026[TABELA_IRRF_2026.length - 1];
  const impostoTabela = Math.max(base * faixa.aliquota - faixa.parcela, 0);
  // Redução da Lei nº 15.270/2025 (sobre o rendimento bruto mensal)
  let reducao = 0;
  if (brutoN <= 5000) reducao = Math.min(impostoTabela, 312.89);
  else if (brutoN <= 7350) reducao = Math.min(impostoTabela, Math.max(978.62 - 0.133145 * brutoN, 0));
  return {
    bruto: r2(brutoN),
    deducoesLegais: r2(deducoes),
    deducaoAplicada: r2(deducaoAplicada),
    usouSimplificado,
    base: r2(base),
    aliquota: faixa.aliquota,
    parcela: faixa.parcela,
    impostoTabela: r2(impostoTabela),
    reducao: r2(reducao),
    imposto: r2(Math.max(impostoTabela - reducao, 0)),
  };
}
export function irrf2026(bruto, deducoesLegais = 0) {
  return irrfDetalhe2026(bruto, deducoesLegais).imposto;
}

export function simplesEfetiva(anexo, rbt12) {
  const chave = String(anexo || 'III').toUpperCase().replace('ANEXO', '').trim();
  const dados = ANEXOS_SIMPLES[chave];
  if (!dados) throw new Error(`Anexo inválido: ${anexo} (use I, II, III, IV ou V)`);
  const receita = Math.max(parseNumero(rbt12), 0);
  let idx = FAIXAS_SIMPLES.findIndex((limite) => receita <= limite);
  if (idx < 0) idx = FAIXAS_SIMPLES.length - 1;
  const nominal = dados.nominal[idx] / 100;
  const parcela = dados.parcela[idx];
  const efetiva = receita > 0 ? Math.max((receita * nominal - parcela) / receita, 0) : nominal;
  return {
    anexo: chave,
    faixa: idx + 1,
    limiteFaixa: FAIXAS_SIMPLES[idx],
    nominal,
    parcela,
    efetiva,
    acimaDoLimite: receita > 4800000,
  };
}

export function dasMeiDetalhe(atividade, salarioMinimo = PARAMETROS2026.salarioMinimo) {
  const sm = parseNumero(salarioMinimo) || PARAMETROS2026.salarioMinimo;
  const atv = String(atividade || 'servicos').toLowerCase();
  const aliquotaInss = atv === 'cargas' ? 0.12 : 0.05;
  const inss = r2(sm * aliquotaInss);
  const icms = ['comercio', 'misto', 'cargas'].includes(atv) ? 1 : 0;
  const iss = ['servicos', 'misto'].includes(atv) ? 5 : 0;
  return { atividade: atv, salarioMinimo: sm, aliquotaInss, inss, icms, iss, total: r2(inss + icms + iss) };
}
export function dasMei(atividade, salarioMinimo = PARAMETROS2026.salarioMinimo) {
  return dasMeiDetalhe(atividade, salarioMinimo).total;
}

export function salarioLiquido(bruto, dependentes = 0, outros = 0) {
  const brutoN = r2(Math.max(parseNumero(bruto), 0));
  const dep = Math.max(Math.trunc(parseNumero(dependentes)), 0);
  const outrosN = r2(Math.max(parseNumero(outros), 0));
  const inss = inssEmpregado2026(brutoN);
  const deducoes = inss + dep * PARAMETROS2026.deducaoDependente;
  const ir = irrfDetalhe2026(brutoN, deducoes);
  return {
    bruto: brutoN, dependentes: dep, outros: outrosN, inss,
    deducoesLegais: r2(deducoes), baseIrrf: ir.base, irrf: ir.imposto, irrfDetalhe: ir,
    liquido: r2(brutoN - inss - ir.imposto - outrosN),
  };
}

// Bruto ↔ líquido (CLT e servidor), retenção automática ou manual.
// Automática CLT: INSS progressivo 2026 + IRRF 2026 (Lei 15.270/2025).
// Automática servidor: RPPS = aliquotaRpps% sobre o bruto (configurável,
// padrão 14%) + IRRF igual. Manual: valor fixo informado prevalece sobre a
// alíquota manual (percentual do bruto). Acréscimos somam ao líquido sem
// retenção; outros descontos são linhas livres (VT, pensão, plano etc.).
export function brutoParaLiquido({
  bruto = 0, regime = 'clt', modo = 'automatico', aliquotaRpps = 14,
  dependentes = 0, acrescimos = 0, outrosDescontos = 0,
  manualPrevAliquota = 0, manualPrevValor = 0,
  manualIrrfAliquota = 0, manualIrrfValor = 0,
} = {}) {
  const brutoN = r2(Math.max(parseNumero(bruto), 0));
  const dep = Math.max(Math.trunc(parseNumero(dependentes)), 0);
  const acrescimosN = r2(Math.max(parseNumero(acrescimos), 0));
  const outrosN = r2(Math.max(parseNumero(outrosDescontos), 0));
  const servidor = String(regime).toLowerCase() === 'servidor';
  const manual = String(modo).toLowerCase() === 'manual';

  let previdencia; let basePrevidencia; let irrf; let irDetalhe = null;
  if (manual) {
    const prevValor = Math.max(parseNumero(manualPrevValor), 0);
    const irValor = Math.max(parseNumero(manualIrrfValor), 0);
    previdencia = r2(prevValor > 0 ? prevValor : brutoN * (Math.min(parseNumero(manualPrevAliquota), 100) / 100));
    irrf = r2(irValor > 0 ? irValor : brutoN * (Math.min(parseNumero(manualIrrfAliquota), 100) / 100));
    basePrevidencia = brutoN;
  } else if (servidor) {
    const aliq = Math.min(Math.max(parseNumero(aliquotaRpps), 0), 100);
    basePrevidencia = brutoN;
    previdencia = r2(brutoN * (aliq / 100));
    irDetalhe = irrfDetalhe2026(brutoN, previdencia + dep * PARAMETROS2026.deducaoDependente);
    irrf = irDetalhe.imposto;
  } else {
    const det = inssDetalhe2026(brutoN);
    basePrevidencia = det.base;
    previdencia = det.total;
    irDetalhe = irrfDetalhe2026(brutoN, previdencia + dep * PARAMETROS2026.deducaoDependente);
    irrf = irDetalhe.imposto;
  }
  const totalDescontos = r2(previdencia + irrf + outrosN);
  return {
    bruto: brutoN, regime: servidor ? 'servidor' : 'clt', modo: manual ? 'manual' : 'automatico',
    aliquotaRpps: parseNumero(aliquotaRpps), dependentes: dep,
    basePrevidencia: r2(basePrevidencia), previdencia, irrf, irrfDetalhe: irDetalhe,
    acrescimos: acrescimosN, outrosDescontos: outrosN, totalDescontos,
    liquido: r2(brutoN - totalDescontos + acrescimosN),
    fgtsInformativo: servidor ? 0 : r2(brutoN * 0.08),
    aliquotaEfetivaPrevidencia: brutoN > 0 ? previdencia / brutoN : 0,
    aliquotaEfetivaIrrf: brutoN > 0 ? irrf / brutoN : 0,
    aliquotaEfetivaTotal: brutoN > 0 ? totalDescontos / brutoN : 0,
  };
}

// Inverso: menor bruto (em centavos) cujo líquido atinge o desejado.
// O líquido é crescente no bruto (margem máxima de retenção < 100%),
// então a busca binária converge; o resultado é conferido de volta.
export function liquidoParaBruto(liquidoDesejado, opcoes = {}) {
  const alvo = r2(Math.max(parseNumero(liquidoDesejado), 0));
  if (alvo <= 0) return { ...brutoParaLiquido({ ...opcoes, bruto: 0 }), liquidoDesejado: alvo };
  let lo = 0; let hi = Math.max(alvo * 2, 1000);
  while (brutoParaLiquido({ ...opcoes, bruto: hi }).liquido < alvo && hi < 1e9) hi *= 2;
  for (let i = 0; i < 80; i += 1) {
    const meio = (lo + hi) / 2;
    if (brutoParaLiquido({ ...opcoes, bruto: meio }).liquido >= alvo) hi = meio; else lo = meio;
  }
  let bruto = Math.ceil(hi * 100) / 100;
  while (brutoParaLiquido({ ...opcoes, bruto }).liquido < alvo) bruto = r2(bruto + 0.01);
  while (bruto > 0 && brutoParaLiquido({ ...opcoes, bruto: r2(bruto - 0.01) }).liquido >= alvo) bruto = r2(bruto - 0.01);
  return { ...brutoParaLiquido({ ...opcoes, bruto }), liquidoDesejado: alvo };
}

export function feriasLiquido(salario, dias = 30, dependentes = 0) {
  const salarioN = Math.max(parseNumero(salario), 0);
  const diasN = Math.min(Math.max(parseNumero(dias), 0), 30);
  const dep = Math.max(Math.trunc(parseNumero(dependentes)), 0);
  const baseFerias = r2((salarioN / 30) * diasN);
  const terco = r2(baseFerias / 3);
  const bruto = r2(baseFerias + terco);
  const inss = inssEmpregado2026(bruto);
  const ir = irrfDetalhe2026(bruto, inss + dep * PARAMETROS2026.deducaoDependente);
  return {
    salario: r2(salarioN), dias: diasN, dependentes: dep, baseFerias, terco, bruto,
    inss, baseIrrf: ir.base, irrf: ir.imposto, irrfDetalhe: ir,
    liquido: r2(bruto - inss - ir.imposto),
  };
}

export function decimoTerceiro(salario, meses = 12, dependentes = 0) {
  const salarioN = Math.max(parseNumero(salario), 0);
  const mesesN = Math.min(Math.max(parseNumero(meses), 0), 12);
  const dep = Math.max(Math.trunc(parseNumero(dependentes)), 0);
  const bruto = r2((salarioN / 12) * mesesN);
  const primeiraParcela = r2(bruto / 2);
  const inss = inssEmpregado2026(bruto);
  const ir = irrfDetalhe2026(bruto, inss + dep * PARAMETROS2026.deducaoDependente);
  const segundaParcela = r2(bruto - primeiraParcela - inss - ir.imposto);
  return {
    salario: r2(salarioN), meses: mesesN, dependentes: dep, bruto, primeiraParcela,
    inss, baseIrrf: ir.base, irrf: ir.imposto, irrfDetalhe: ir, segundaParcela,
    liquidoTotal: r2(primeiraParcela + segundaParcela),
  };
}

export function rescisao({
  salario = 0, diasMes = 0, anosServico = 0, avisoDias = 0,
  mesesFerias = 0, meses13 = 0, saldoFgts = 0, dependentes = 0,
} = {}) {
  const salarioN = Math.max(parseNumero(salario), 0);
  const dias = Math.min(Math.max(parseNumero(diasMes), 0), 30);
  const anos = Math.max(parseNumero(anosServico), 0);
  const avisoInformado = Math.max(parseNumero(avisoDias), 0);
  const aviso = avisoInformado > 0 ? avisoInformado : Math.min(90, 30 + 3 * Math.trunc(anos));
  const mFerias = Math.min(Math.max(parseNumero(mesesFerias), 0), 12);
  const m13 = Math.min(Math.max(parseNumero(meses13), 0), 12);
  const fgts = Math.max(parseNumero(saldoFgts), 0);
  const dep = Math.max(Math.trunc(parseNumero(dependentes)), 0);

  const saldoSalario = r2((salarioN / 30) * dias);
  const avisoPrevio = r2((salarioN / 30) * aviso);
  const feriasProp = r2((salarioN / 12) * mFerias);
  const tercoFerias = r2(feriasProp / 3);
  const decimoProp = r2((salarioN / 12) * m13);
  const multaFgts = r2(fgts * 0.4);
  const bruto = r2(saldoSalario + avisoPrevio + feriasProp + tercoFerias + decimoProp + multaFgts);
  // INSS/IRRF incidem só sobre saldo de salário + 13º proporcional.
  // Aviso prévio indenizado e férias indenizadas (+1/3) são isentos.
  const baseTributavel = r2(saldoSalario + decimoProp);
  const inss = inssEmpregado2026(baseTributavel);
  const ir = irrfDetalhe2026(baseTributavel, inss + dep * PARAMETROS2026.deducaoDependente);
  return {
    salario: r2(salarioN), diasMes: dias, anosServico: anos, avisoDias: aviso,
    avisoAutomatico: avisoInformado <= 0, mesesFerias: mFerias, meses13: m13,
    saldoFgts: r2(fgts), dependentes: dep,
    saldoSalario, avisoPrevio, feriasProp, tercoFerias, decimoProp, multaFgts,
    bruto, baseTributavel, inss, baseIrrf: ir.base, irrf: ir.imposto, irrfDetalhe: ir,
    liquido: r2(bruto - inss - ir.imposto),
  };
}

// Alíquota de CPP (contribuição patronal) por regime — usada em custo do
// funcionário e no intermitente. Simples I, II, III e V: CPP dentro do DAS (0 fora).
export function aliquotaCpp(regime, rat = 2) {
  switch (String(regime || 'simples').toLowerCase()) {
    case 'mei': return 0.03;
    case 'simples': return 0;
    case 'anexoiv': case 'anexo-iv': case 'iv': return 0.2 + Math.max(parseNumero(rat), 0) / 100;
    case 'presumido': return 0.278;
    default: return 0;
  }
}

export function custoFuncionario(salario, regime = 'simples', rat = 2) {
  const salarioN = Math.max(parseNumero(salario), 0);
  const ferias = salarioN / 9;      // férias + 1/3 provisionados: 11,11%
  const decimo = salarioN / 12;     // 13º provisionado: 8,33%
  const base = salarioN + ferias + decimo;
  const fgts = base * 0.08;
  const cppAliq = aliquotaCpp(regime, rat);
  const cpp = base * cppAliq;
  return {
    salario: r2(salarioN), regime: String(regime), rat: parseNumero(rat),
    ferias: r2(ferias), decimo: r2(decimo), provisoes: r2(ferias + decimo),
    baseEncargos: r2(base), fgts: r2(fgts), cppAliquota: cppAliq, cpp: r2(cpp),
    custoTotal: r2(base + fgts + cpp),
  };
}

export function custoHoraIntermitente({ salarioRef = PARAMETROS2026.salarioMinimo, divisor = 220, regime = 'mei', rat = 2 } = {}) {
  const salario = Math.max(parseNumero(salarioRef), 0);
  const div = Math.max(parseNumero(divisor), 1);
  // Composição sem arredondar no meio: hora + DSR (hora/6) = remuneração;
  // férias+1/3 = remuneração/9; 13º = remuneração/12; FGTS 8% e CPP sobre
  // (remuneração + férias + 13º). Componentes exibidos arredondados em
  // centavos; o total fecha em R$ 11,40 no caso MEI 1.621/220.
  const hora = salario / div;
  const dsr = hora / 6;
  const remuneracao = hora + dsr;
  const ferias = remuneracao / 9;
  const decimo = remuneracao / 12;
  const baseEncargos = remuneracao + ferias + decimo;
  const fgts = baseEncargos * 0.08;
  const cppAliq = aliquotaCpp(regime, rat);
  const cpp = baseEncargos * cppAliq;
  const custoHora = baseEncargos + fgts + cpp;
  return {
    salarioRef: r2(salario), divisor: div, regime: String(regime), rat: parseNumero(rat),
    hora: r2(hora), dsr: r2(dsr), remuneracao: r2(remuneracao),
    ferias: r2(ferias), decimo: r2(decimo), baseEncargos: r2(baseEncargos),
    fgts: r2(fgts), cppAliquota: cppAliq, cpp: r2(cpp), custoHora: r2(custoHora),
  };
}

export function fatorR(folha12, receita12) {
  const receita = parseNumero(receita12);
  if (receita <= 0) return 0;
  return Math.max(parseNumero(folha12), 0) / receita;
}

export function carneLeao({ receita = 0, despesas = 0, dependentes = 0 } = {}) {
  const receitaN = Math.max(parseNumero(receita), 0);
  const despesasN = Math.max(parseNumero(despesas), 0);
  const dep = Math.max(Math.trunc(parseNumero(dependentes)), 0);
  // INSS do contribuinte individual: 20% sobre a RECEITA, base entre o
  // salário mínimo e o teto (não é sobre receita − despesas).
  const baseInss = receitaN > 0
    ? Math.min(Math.max(receitaN, PARAMETROS2026.salarioMinimo), PARAMETROS2026.tetoInss)
    : 0;
  const inss = r2(baseInss * 0.2);
  const deducoes = despesasN + inss + dep * PARAMETROS2026.deducaoDependente;
  const ir = irrfDetalhe2026(receitaN, deducoes);
  return {
    receita: r2(receitaN), despesas: r2(despesasN), dependentes: dep,
    baseInss: r2(baseInss), inss, deducoesLegais: r2(deducoes),
    baseIrrf: ir.base, irrf: ir.imposto, irrfDetalhe: ir,
    totalImpostos: r2(inss + ir.imposto),
    liquido: r2(receitaN - despesasN - inss - ir.imposto),
  };
}

export function proLaboreLucros({ proLabore = 0, lucros = 0 } = {}) {
  const pro = Math.max(parseNumero(proLabore), 0);
  const luc = Math.max(parseNumero(lucros), 0);
  const baseInss = Math.min(pro, PARAMETROS2026.tetoInss);
  const inss = r2(baseInss * 0.11);
  const ir = irrfDetalhe2026(pro, inss);
  // Lei 15.270/2025 (art. 6º-A da Lei 9.250/1995): lucros acima de
  // R$ 50.000/mês sofrem retenção de 10% sobre o total distribuído.
  const retencaoLucros = luc > 50000 ? r2(luc * 0.1) : 0;
  return {
    proLabore: r2(pro), lucros: r2(luc), baseInss: r2(baseInss), inss,
    baseIrrf: ir.base, irrf: ir.imposto, irrfDetalhe: ir,
    liquidoProLabore: r2(pro - inss - ir.imposto),
    retencaoLucros, liquidoLucros: r2(luc - retencaoLucros),
    liquidoTotal: r2(pro - inss - ir.imposto + luc - retencaoLucros),
    cppInformativa: r2(pro * 0.2),
  };
}

export function valeTransporte(salario, custoMensal) {
  const salarioN = Math.max(parseNumero(salario), 0);
  const custo = Math.max(parseNumero(custoMensal), 0);
  const desconto = r2(Math.min(salarioN * 0.06, custo));
  return {
    salario: r2(salarioN), custoMensal: r2(custo), seisPorCento: r2(salarioN * 0.06),
    desconto, custoEmpregador: r2(custo - desconto),
  };
}

// ---------- definição dos campos ----------
const moeda = (id, label, padrao, ajuda, obrigatorio = true) =>
  ({ id, label, tipo: 'moeda', padrao, ajuda, obrigatorio });
const numero = (id, label, padrao, ajuda, obrigatorio = true) =>
  ({ id, label, tipo: 'numero', padrao, ajuda, obrigatorio });
const percentual = (id, label, padrao, ajuda, obrigatorio = true) =>
  ({ id, label, tipo: 'percentual', padrao, ajuda, obrigatorio });
const selecao = (id, label, padrao, ajuda, opcoes, obrigatorio = true) =>
  ({ id, label, tipo: 'select', padrao, ajuda, opcoes, obrigatorio });

const OPCOES_ANEXO = ['I', 'II', 'III', 'IV', 'V'].map((a) => ({ valor: a, label: `Anexo ${a}` }));
const OPCOES_REGIME_CPP = [
  { valor: 'mei', label: 'MEI (CPP de 3%)' },
  { valor: 'simples', label: 'Simples Anexos I, II, III ou V (CPP no DAS)' },
  { valor: 'anexoIV', label: 'Simples Anexo IV (CPP 20% + RAT fora do DAS)' },
  { valor: 'presumido', label: 'Lucro Presumido (≈27,8%)' },
];
const OPCOES_RAT = [1, 2, 3].map((r) => ({ valor: String(r), label: `RAT ${r}%` }));

function linhasIrrf(ir) {
  const linhas = [
    linha('Base do IRRF (bruto − maior dedução)', fmtBRL(ir.base)),
    linha(
      ir.usouSimplificado
        ? 'Dedução aplicada: desconto simplificado'
        : 'Dedução aplicada: deduções legais (INSS + dependentes)',
      fmtBRL(ir.deducaoAplicada)
    ),
  ];
  if (ir.impostoTabela > 0) {
    linhas.push(linha(`IRRF pela tabela (${fmtPctDec(ir.aliquota)} − parcela ${fmtBRL(ir.parcela)})`, fmtBRL(ir.impostoTabela)));
  }
  if (ir.reducao > 0) {
    linhas.push(linha('Redução da Lei nº 15.270/2025', `− ${fmtBRL(ir.reducao)}`));
  }
  linhas.push(linha('IRRF devido', fmtBRL(ir.imposto), true));
  return linhas;
}

// ---------- as 21 calculadoras ----------
export const CALCULADORAS = [
  // ===== Calculadoras (21) — grupos da vitrine: MEI e Simples · Impostos e PF · Folha e RH · Salário e preço =====
  {
    id: 'das-mei',
    grupo: 'MEI e Simples',
    titulo: 'DAS do MEI',
    descricao: 'Valor mensal do DAS do MEI por atividade: INSS sobre o salário mínimo, mais ICMS e/ou ISS fixos.',
    fonte: 'LC nº 123/2006, art. 18-A; salário mínimo de 2026: R$ 1.621,00.',
    selo: SELO,
    campos: [
      selecao('atividade', 'Atividade do MEI', 'servicos', 'Define o INSS (5% ou 12% p/ cargas) e ICMS/ISS.', [
        { valor: 'comercio', label: 'Comércio / indústria' },
        { valor: 'servicos', label: 'Serviços' },
        { valor: 'misto', label: 'Comércio + serviços (misto)' },
        { valor: 'cargas', label: 'Transporte de cargas (MEI caminhoneiro)' },
      ]),
      moeda('salarioMinimo', 'Salário mínimo', 1621, 'Base do INSS do MEI em 2026.'),
    ],
    calcular(valores) {
      const avisos = [];
      const sm = num(valores, 'salarioMinimo', avisos, 'Salário mínimo');
      const d = dasMeiDetalhe(sel(valores, 'atividade', 'servicos'), sm || PARAMETROS2026.salarioMinimo);
      const linhas = [
        linha(`INSS (${fmtPctDec(d.aliquotaInss)} de ${fmtBRL(d.salarioMinimo)})`, fmtBRL(d.inss)),
      ];
      if (d.icms) linhas.push(linha('ICMS (fixo)', fmtBRL(d.icms)));
      if (d.iss) linhas.push(linha('ISS (fixo)', fmtBRL(d.iss)));
      linhas.push(linha('DAS mensal', fmtBRL(d.total), true));
      linhas.push(linha('DAS no ano (12 meses)', fmtBRL(d.total * 12)));
      return resultado(linhas, 'DAS mensal do MEI', d.total, avisos);
    },
  },
  {
    id: 'limite-mei',
    grupo: 'MEI e Simples',
    titulo: 'Limite de faturamento do MEI',
    descricao: 'Limite proporcional aos meses de atividade, percentual já usado e projeção do ano, com alertas de desenquadramento.',
    fonte: 'LC nº 123/2006, art. 18-A; limites: R$ 81 mil (2026), R$ 110 mil (2027) e R$ 140 mil (2028).',
    selo: SELO,
    campos: [
      selecao('ano', 'Ano', '2026', 'Limite anual do MEI no ano escolhido.', [
        { valor: '2026', label: '2026 — R$ 81.000,00' },
        { valor: '2027', label: '2027 — R$ 110.000,00' },
        { valor: '2028', label: '2028 — R$ 140.000,00' },
      ]),
      numero('meses', 'Meses de atividade no ano', 12, 'De 1 a 12. Quem abriu no meio do ano tem limite proporcional.'),
      moeda('faturado', 'Faturado até agora no ano', 0, 'Receita bruta acumulada no ano.'),
    ],
    calcular(valores) {
      const avisos = [];
      const ano = sel(valores, 'ano', '2026');
      const limiteAnual = PARAMETROS2026.limiteMei[ano] || 81000;
      let meses = num(valores, 'meses', avisos, 'Meses de atividade');
      if (meses > 12) { avisos.push('Meses de atividade acima de 12 — limitado a 12.'); meses = 12; }
      if (meses < 1) { avisos.push('Informe ao menos 1 mês de atividade.'); meses = 1; }
      const faturado = num(valores, 'faturado', avisos, 'Faturado');
      const limiteProporcional = r2((limiteAnual / 12) * meses);
      const mediaMensal = r2(faturado / meses);
      const projecaoAno = r2(mediaMensal * 12);
      const percentualUsado = limiteProporcional > 0 ? (faturado / limiteProporcional) * 100 : 0;
      const linhas = [
        linha(`Limite anual do MEI em ${ano}`, fmtBRL(limiteAnual)),
        linha(`Limite proporcional (${fmtNum(meses, 0)} ${meses === 1 ? 'mês' : 'meses'})`, fmtBRL(limiteProporcional), true),
        linha('Faturado até agora', fmtBRL(faturado)),
        linha('Percentual do limite proporcional já usado', fmtPct(percentualUsado)),
        linha('Média mensal de faturamento', fmtBRL(mediaMensal)),
        linha('Projeção para 12 meses nessa média', fmtBRL(projecaoAno)),
        linha('Folga até o limite proporcional', fmtBRL(Math.max(limiteProporcional - faturado, 0))),
      ];
      if (faturado > limiteProporcional * 1.2) {
        avisos.push('Estouro acima de 20% do limite: desenquadramento retroativo a janeiro do ano (ou ao início da atividade), com impostos de ME desde então.');
      } else if (faturado > limiteProporcional) {
        avisos.push('Limite estourado em até 20%: desenquadramento a partir de janeiro do ano seguinte, pagando DAS complementar sobre o excesso.');
      } else if (projecaoAno > limiteAnual) {
        avisos.push('Na média atual, a projeção anual passa do limite — acompanhe mês a mês para não desenquadrar.');
      }
      return resultado(linhas, 'Limite proporcional do MEI', limiteProporcional, avisos);
    },
  },
  {
    id: 'das-simples',
    grupo: 'MEI e Simples',
    titulo: 'DAS do Simples Nacional',
    descricao: 'Alíquota efetiva e DAS do mês a partir do anexo, da receita do mês e da receita bruta dos últimos 12 meses (RBT12).',
    fonte: 'LC nº 123/2006, arts. 18 e 18-A e Anexos I a V. Efetiva = (RBT12 × nominal − parcela) ÷ RBT12.',
    selo: SELO,
    campos: [
      selecao('anexo', 'Anexo do Simples', 'III', 'I comércio, II indústria, III/V serviços, IV serviços com CPP fora do DAS.', OPCOES_ANEXO),
      moeda('receitaMes', 'Receita do mês', 0, 'Faturamento do mês de apuração.'),
      moeda('rbt12', 'RBT12 (receita dos últimos 12 meses)', 0, 'Soma da receita bruta dos 12 meses anteriores ao mês de apuração.'),
    ],
    calcular(valores) {
      const avisos = [];
      const anexo = sel(valores, 'anexo', 'III');
      const receitaMes = num(valores, 'receitaMes', avisos, 'Receita do mês');
      let rbt12 = num(valores, 'rbt12', avisos, 'RBT12');
      if (rbt12 <= 0 && receitaMes > 0) {
        rbt12 = receitaMes * 12;
        avisos.push('RBT12 não informado — estimado como receita do mês × 12. Confira o valor real dos últimos 12 meses.');
      }
      if (rbt12 > 4800000) avisos.push('RBT12 acima de R$ 4.800.000,00: fora do limite do Simples Nacional — cálculo apenas ilustrativo na última faixa.');
      const s = simplesEfetiva(anexo, rbt12);
      const das = r2(receitaMes * s.efetiva);
      const linhas = [
        linha('Anexo / faixa', `Anexo ${s.anexo} — ${s.faixa}ª faixa (RBT12 até ${fmtBRL(s.limiteFaixa)})`),
        linha('Alíquota nominal da faixa', fmtPctDec(s.nominal)),
        linha('Parcela a deduzir', fmtBRL(s.parcela)),
        linha('Alíquota efetiva', fmtPctDec(s.efetiva), true),
        linha('Receita do mês', fmtBRL(receitaMes)),
        linha('DAS do mês', fmtBRL(das), true),
      ];
      if (anexo === 'IV') {
        avisos.push('Anexo IV: a CPP (20% + RAT sobre a folha) NÃO está no DAS — é recolhida à parte, na guia da folha (DCTFWeb).');
        linhas.push(linha('CPP do Anexo IV', 'fora do DAS (20% + RAT sobre a folha)'));
      }
      return resultado(linhas, 'DAS do mês (Simples)', das, avisos);
    },
  },
  {
    id: 'fator-r',
    grupo: 'MEI e Simples',
    titulo: 'Fator R (Anexo III × V)',
    descricao: 'Compara folha e receita dos últimos 12 meses: Fator R de 28% ou mais leva ao Anexo III; abaixo, ao Anexo V.',
    fonte: 'LC nº 123/2006, art. 18, § 5º-J. Folha = salários + pró-labore + encargos dos últimos 12 meses.',
    selo: SELO,
    campos: [
      moeda('folha12', 'Folha total dos últimos 12 meses', 0, 'Salários + pró-labore + encargos (INSS, FGTS) pagos nos últimos 12 meses.'),
      moeda('receita12', 'Receita dos últimos 12 meses (RBT12)', 0, 'Receita bruta acumulada nos últimos 12 meses.'),
    ],
    calcular(valores) {
      const avisos = [];
      const folha = num(valores, 'folha12', avisos, 'Folha de 12 meses');
      const receita = num(valores, 'receita12', avisos, 'Receita de 12 meses');
      if (receita > 4800000) avisos.push('Receita de 12 meses acima de R$ 4.800.000,00: fora do limite do Simples Nacional.');
      const fr = fatorR(folha, receita);
      const anexoAtual = fr >= 0.28 ? 'III' : 'V';
      const receitaMes = receita / 12;
      const sIII = simplesEfetiva('III', receita);
      const sV = simplesEfetiva('V', receita);
      const dasIII = r2(receitaMes * sIII.efetiva);
      const dasV = r2(receitaMes * sV.efetiva);
      const folhaNecessaria = r2(receita * 0.28);
      const folhaQueFalta = r2(Math.max(folhaNecessaria - folha, 0));
      const economiaMes = r2(dasV - dasIII);
      const linhas = [
        linha('Fator R (folha ÷ receita)', fmtPctDec(fr), true),
        linha('Anexo aplicável', `Anexo ${anexoAtual} (${fr >= 0.28 ? 'Fator R ≥ 28%' : 'Fator R < 28%'})`, true),
        linha('Receita mensal média (RBT12 ÷ 12)', fmtBRL(receitaMes)),
        linha(`DAS mensal no Anexo III (efetiva ${fmtPctDec(sIII.efetiva)})`, fmtBRL(dasIII)),
        linha(`DAS mensal no Anexo V (efetiva ${fmtPctDec(sV.efetiva)})`, fmtBRL(dasV)),
        linha('Economia mensal do Anexo III sobre o V', fmtBRL(economiaMes), true),
        linha('Economia em 12 meses', fmtBRL(economiaMes * 12)),
        linha('Folha de 12 meses necessária p/ 28%', fmtBRL(folhaNecessaria)),
        linha('Folha que falta para atingir 28%', fmtBRL(folhaQueFalta)),
      ];
      if (anexoAtual === 'V' && folhaQueFalta > 0) {
        avisos.push(`Aumentar a folha (ex.: pró-labore) em ${fmtBRL(folhaQueFalta)} nos 12 meses levaria ao Anexo III — compare com o custo de INSS/IRRF desse aumento.`);
      }
      return resultado(linhas, 'Economia mensal (Anexo III × V)', economiaMes, avisos);
    },
  },
  {
    id: 'pro-labore-lucros',
    grupo: 'Impostos e PF',
    titulo: 'Pró-labore × distribuição de lucros',
    descricao: 'INSS e IRRF do pró-labore e retenção sobre lucros acima de R$ 50 mil/mês, com o líquido de cada um.',
    fonte: 'INSS 11% até o teto; IRRF 2026 com redução da Lei nº 15.270/2025; retenção de 10% sobre lucros > R$ 50.000/mês (art. 6º-A da Lei nº 9.250/1995).',
    selo: SELO,
    campos: [
      moeda('proLabore', 'Pró-labore mensal', 1621, 'Valor bruto retirado como pró-labore no mês.'),
      moeda('lucros', 'Lucros distribuídos no mês', 0, 'Total de lucros/dividendos distribuídos no mês.'),
      selecao('contextoCpp', 'Regime da empresa (p/ CPP informativa)', 'simples', 'Fora do Simples (ou no Anexo IV) há CPP de 20% sobre o pró-labore.', [
        { valor: 'simples', label: 'Simples Anexos I, II, III ou V (CPP no DAS)' },
        { valor: 'fora', label: 'Anexo IV / Lucro Presumido / Real (CPP 20% à parte)' },
      ]),
    ],
    calcular(valores) {
      const avisos = [];
      const pro = num(valores, 'proLabore', avisos, 'Pró-labore');
      const lucros = num(valores, 'lucros', avisos, 'Lucros');
      avisoSalarioMinimo(pro, avisos, 'Pró-labore');
      const d = proLaboreLucros({ proLabore: pro, lucros });
      const linhas = [
        linha('Pró-labore bruto', fmtBRL(d.proLabore)),
        linha(`INSS do sócio (11% sobre ${fmtBRL(d.baseInss)})`, `− ${fmtBRL(d.inss)}`),
        ...linhasIrrf(d.irrfDetalhe),
        linha('Pró-labore líquido', fmtBRL(d.liquidoProLabore), true),
        linha('Lucros distribuídos', fmtBRL(d.lucros)),
        linha(
          d.retencaoLucros > 0 ? 'Retenção sobre lucros (10% do total, pois > R$ 50.000,00)' : 'Retenção sobre lucros (até R$ 50.000,00/mês)',
          d.retencaoLucros > 0 ? `− ${fmtBRL(d.retencaoLucros)}` : fmtBRL(0)
        ),
        linha('Lucros líquidos', fmtBRL(d.liquidoLucros), true),
        linha('Total líquido no mês (pró-labore + lucros)', fmtBRL(d.liquidoTotal), true),
      ];
      if (sel(valores, 'contextoCpp', 'simples') === 'fora') {
        linhas.push(linha('CPP patronal informativa (20% do pró-labore, custo da empresa)', fmtBRL(d.cppInformativa)));
        avisos.push('CPP de 20% é custo da empresa (fora do Simples/Anexo IV) e não foi descontada do líquido do sócio.');
      }
      if ((pro + lucros) * 12 > 600000) {
        avisos.push('Renda anual acima de R$ 600.000,00: atenção ao imposto de renda mínimo (IRPFM) da Lei nº 15.270/2025 na declaração anual.');
      }
      return resultado(linhas, 'Total líquido (pró-labore + lucros)', d.liquidoTotal, avisos);
    },
  },
  {
    id: 'carne-leao',
    grupo: 'Impostos e PF',
    titulo: 'Carnê-leão (autônomo / PF)',
    descricao: 'INSS de 20% sobre a receita e IR mensal do autônomo, com despesas do livro-caixa e dependentes.',
    fonte: 'INSS contribuinte individual 20% (base entre salário mínimo e teto); tabela IRRF 2026 e redução da Lei nº 15.270/2025.',
    selo: SELO,
    campos: [
      moeda('receita', 'Receita do mês', 0, 'Total recebido no mês de pessoas físicas ou do exterior.'),
      moeda('despesas', 'Despesas do livro-caixa', 0, 'Despesas dedutíveis do mês (aluguel, material, etc.).', false),
      numero('dependentes', 'Dependentes', 0, 'Cada dependente deduz R$ 189,59 da base do IR.', false),
    ],
    calcular(valores) {
      const avisos = [];
      const receita = num(valores, 'receita', avisos, 'Receita');
      const despesas = num(valores, 'despesas', avisos, 'Despesas');
      const dependentes = num(valores, 'dependentes', avisos, 'Dependentes');
      const d = carneLeao({ receita, despesas, dependentes });
      if (receita > 0 && receita < PARAMETROS2026.salarioMinimo) {
        avisos.push(`Receita abaixo do salário mínimo: INSS calculado sobre o mínimo de ${fmtBRL(PARAMETROS2026.salarioMinimo)}.`);
      }
      if (receita > PARAMETROS2026.tetoInss) {
        avisos.push(`Receita acima do teto: INSS limitado a 20% de ${fmtBRL(PARAMETROS2026.tetoInss)}.`);
      }
      const linhas = [
        linha('Receita do mês', fmtBRL(d.receita)),
        linha(`INSS (20% sobre a receita; base ${fmtBRL(d.baseInss)})`, `− ${fmtBRL(d.inss)}`),
        linha('Despesas do livro-caixa', `− ${fmtBRL(d.despesas)}`),
        ...linhasIrrf(d.irrfDetalhe),
        linha('Total de impostos (INSS + IR)', fmtBRL(d.totalImpostos), true),
        linha('Líquido (receita − despesas − impostos)', fmtBRL(d.liquido), true),
      ];
      return resultado(linhas, 'Total de impostos (carnê-leão)', d.totalImpostos, avisos);
    },
  },
  {
    id: 'ibs-cbs',
    grupo: 'Impostos e PF',
    titulo: 'IBS/CBS — projeção da reforma tributária',
    descricao: 'Estimativa do débito de IBS/CBS com redução por setor e créditos, para planejar preços na transição.',
    fonte: 'LC nº 214/2025: redução de 60% p/ saúde/educação (Anexo III) e alíquota zero p/ cesta básica; alíquota cheia de referência em definição.',
    selo: SELO_PROJECAO,
    campos: [
      moeda('receita', 'Receita do mês', 0, 'Faturamento mensal sujeito a IBS/CBS.'),
      percentual('aliquotaCheia', 'Alíquota cheia (IBS + CBS)', 26.5, 'Referência de projeção — a alíquota final ainda será fixada.'),
      selecao('setor', 'Setor / redução da alíquota', '0', 'Redução prevista na LC nº 214/2025.', [
        { valor: '0', label: 'Sem redução (alíquota cheia)' },
        { valor: '60', label: 'Saúde / educação — redução de 60% (Anexo III)' },
        { valor: '100', label: 'Cesta básica — alíquota zero (redução de 100%)' },
      ]),
      moeda('creditos', 'Créditos do mês (compras/insumos)', 0, 'IBS/CBS pago nas aquisições, abatido do débito.', false),
    ],
    calcular(valores) {
      const avisos = ['Projeção: a alíquota de referência do IBS/CBS ainda está em definição — use para planejar, não para recolher.'];
      const receita = num(valores, 'receita', avisos, 'Receita');
      const cheia = pct(valores, 'aliquotaCheia', avisos, 'Alíquota cheia');
      const reducao = parseNumero(sel(valores, 'setor', '0'));
      const creditos = num(valores, 'creditos', avisos, 'Créditos');
      const efetiva = cheia * (1 - reducao / 100);
      const debito = r2(receita * (efetiva / 100));
      const aRecolher = r2(Math.max(debito - creditos, 0));
      const linhas = [
        linha('Receita do mês', fmtBRL(receita)),
        linha('Alíquota cheia de referência', fmtPct(cheia)),
        linha('Redução do setor', fmtPct(reducao, 0)),
        linha('Alíquota efetiva projetada', fmtPct(efetiva), true),
        linha('Débito de IBS/CBS', fmtBRL(debito)),
        linha('Créditos abatidos', `− ${fmtBRL(Math.min(creditos, debito))}`),
        linha('IBS/CBS a recolher (projeção)', fmtBRL(aRecolher), true),
      ];
      if (creditos > debito) avisos.push(`Créditos excedentes de ${fmtBRL(creditos - debito)} ficariam para compensação em meses seguintes.`);
      return resultado(linhas, 'IBS/CBS a recolher (projeção)', aRecolher, avisos);
    },
  },
  {
    id: 'parcelamento',
    grupo: 'Impostos e PF',
    titulo: 'Parcelamento de débitos',
    descricao: 'Parcela mensal pela Tabela Price, com multa, juros, entrada e alerta da parcela mínima.',
    fonte: 'Parcelamento ordinário (até 60 parcelas); parcela mínima de R$ 50,00 (MEI) e R$ 300,00 (ME/EPP).',
    selo: SELO,
    campos: [
      moeda('principal', 'Valor principal do débito', 0, 'Débito sem multa e sem juros de parcelamento.'),
      percentual('multa', 'Multa', 20, 'Percentual de multa sobre o principal.', false),
      percentual('jurosMes', 'Juros ao mês', 1, 'Taxa mensal do parcelamento (referência: Selic).', false),
      numero('parcelas', 'Número de parcelas (1 a 60)', 12, 'Máximo de 60 parcelas no parcelamento ordinário.'),
      moeda('entrada', 'Entrada (se houver)', 0, 'Valor pago na adesão, abatido do total.', false),
      selecao('tipo', 'Tipo de empresa (parcela mínima)', 'me', 'Define a parcela mínima exigida.', [
        { valor: 'mei', label: 'MEI — parcela mínima de R$ 50,00' },
        { valor: 'me', label: 'ME/EPP — parcela mínima de R$ 300,00' },
      ]),
    ],
    calcular(valores) {
      const avisos = [];
      const principal = num(valores, 'principal', avisos, 'Principal');
      const multaPct = pct(valores, 'multa', avisos, 'Multa');
      const jurosPct = pct(valores, 'jurosMes', avisos, 'Juros ao mês');
      let parcelas = Math.trunc(num(valores, 'parcelas', avisos, 'Parcelas'));
      if (parcelas > 60) { avisos.push('Parcelas acima de 60 — travado em 60 (limite do parcelamento ordinário).'); parcelas = 60; }
      if (parcelas < 1) { avisos.push('Informe ao menos 1 parcela.'); parcelas = 1; }
      const entrada = num(valores, 'entrada', avisos, 'Entrada');
      const multaValor = r2(principal * (multaPct / 100));
      const totalComMulta = r2(principal + multaValor);
      const financiado = r2(Math.max(totalComMulta - entrada, 0));
      if (entrada > totalComMulta) avisos.push('Entrada maior que o débito com multa — financiado considerado R$ 0,00.');
      const i = jurosPct / 100;
      const parcela = financiado <= 0 ? 0
        : i > 0 ? r2((financiado * i) / (1 - Math.pow(1 + i, -parcelas)))
        : r2(financiado / parcelas);
      const totalParcelas = r2(parcela * parcelas);
      const jurosTotais = r2(totalParcelas - financiado);
      const totalPago = r2(entrada + totalParcelas);
      const minima = sel(valores, 'tipo', 'me') === 'mei' ? 50 : 300;
      if (parcela > 0 && parcela < minima) {
        avisos.push(`Parcela de ${fmtBRL(parcela)} abaixo da mínima de ${fmtBRL(minima)} — reduza o número de parcelas.`);
      }
      const linhas = [
        linha('Principal', fmtBRL(principal)),
        linha(`Multa (${fmtPct(multaPct)})`, fmtBRL(multaValor)),
        linha('Total com multa', fmtBRL(totalComMulta)),
        linha('Entrada', `− ${fmtBRL(entrada)}`),
        linha('Valor financiado', fmtBRL(financiado)),
        linha(`Juros totais (${fmtPct(jurosPct)} ao mês, Tabela Price)`, fmtBRL(jurosTotais)),
        linha(`${parcelas}× parcela mensal`, fmtBRL(parcela), true),
        linha('Total pago (entrada + parcelas)', fmtBRL(totalPago), true),
      ];
      return resultado(linhas, 'Parcela mensal do parcelamento', parcela, avisos);
    },
  },
  {
    id: 'comparador-regimes',
    grupo: 'MEI e Simples',
    titulo: 'Comparador de regimes (serviços)',
    descricao: 'Custo mensal estimado de MEI, Simples (Anexos III e V), Lucro Presumido e pessoa física, componente a componente.',
    fonte: 'LC nº 123/2006; Presumido serviços: IRPJ 4,8% + adicional, CSLL 2,88%, PIS 0,65%, COFINS 3%; PF: INSS 20% + carnê-leão.',
    selo: SELO,
    campos: [
      moeda('faturamento', 'Faturamento mensal', 0, 'Receita mensal de serviços.'),
      moeda('proLabore', 'Pró-labore mensal', 1621, 'Base de INSS/IRRF do sócio e da CPP no Presumido.'),
      percentual('iss', 'ISS do município', 5, 'Alíquota de ISS sobre serviços (usada no Presumido e na PF).'),
    ],
    calcular(valores) {
      const avisos = ['Estimativa mensal simplificada, sem folha de funcionários nem créditos de PIS/COFINS — confirme antes de trocar de regime.'];
      const fat = num(valores, 'faturamento', avisos, 'Faturamento');
      const pro = num(valores, 'proLabore', avisos, 'Pró-labore');
      const issPct = pct(valores, 'iss', avisos, 'ISS');
      const rbt12 = fat * 12;
      if (rbt12 > 4800000) avisos.push('Faturamento anual acima de R$ 4.800.000,00: Simples Nacional indisponível (valores apenas ilustrativos).');
      const inssPro = r2(Math.min(pro, PARAMETROS2026.tetoInss) * 0.11);
      const irrfPro = irrf2026(pro, inssPro);
      const regimes = [];

      // MEI
      if (rbt12 <= PARAMETROS2026.limiteMei[2026]) {
        const das = dasMei('servicos');
        regimes.push({ nome: 'MEI (serviços)', total: das, componentes: [['DAS do MEI (serviços)', das]] });
      } else {
        regimes.push({ nome: 'MEI (serviços)', total: null, componentes: [['Situação', 'acima do limite do MEI (R$ 81.000,00/ano)']] });
      }
      // Simples III e V (SLU)
      for (const anexo of ['III', 'V']) {
        const s = simplesEfetiva(anexo, rbt12);
        const das = r2(fat * s.efetiva);
        regimes.push({
          nome: `Simples Anexo ${anexo} (SLU)`,
          total: r2(das + inssPro + irrfPro),
          componentes: [
            [`DAS (efetiva ${fmtPctDec(s.efetiva)} sobre o faturamento)`, das],
            ['INSS do pró-labore (11%)', inssPro],
            ['IRRF do pró-labore', irrfPro],
          ],
        });
      }
      // Lucro Presumido
      const lucroPresumido = fat * 0.32;
      const adicional = r2(Math.max(lucroPresumido - 20000, 0) * 0.1);
      const presumidoComp = [
        ['IRPJ (4,8% do faturamento)', r2(fat * 0.048)],
        ['Adicional de IRPJ (10% do lucro presumido acima de R$ 20.000,00/mês)', adicional],
        ['CSLL (2,88% do faturamento)', r2(fat * 0.0288)],
        ['PIS (0,65%)', r2(fat * 0.0065)],
        ['COFINS (3%)', r2(fat * 0.03)],
        [`ISS (${fmtPct(issPct)})`, r2(fat * (issPct / 100))],
        ['CPP (20% do pró-labore)', r2(pro * 0.2)],
        ['INSS do pró-labore (11%)', inssPro],
        ['IRRF do pró-labore', irrfPro],
      ];
      regimes.push({
        nome: 'Lucro Presumido',
        total: r2(presumidoComp.reduce((soma, [, v]) => soma + v, 0)),
        componentes: presumidoComp,
      });
      // Pessoa física
      const pf = carneLeao({ receita: fat, despesas: 0, dependentes: 0 });
      const issPf = r2(fat * (issPct / 100));
      regimes.push({
        nome: 'Pessoa física (autônomo)',
        total: r2(pf.inss + pf.irrf + issPf),
        componentes: [
          ['INSS (20% sobre a receita, até o teto)', pf.inss],
          ['Carnê-leão (IR)', pf.irrf],
          [`ISS (${fmtPct(issPct)})`, issPf],
        ],
      });

      const linhas = [];
      for (const regime of regimes) {
        for (const [label, valor] of regime.componentes) {
          linhas.push(linha(`${regime.nome} — ${label}`, typeof valor === 'number' ? fmtBRL(valor) : valor));
        }
        linhas.push(linha(
          `${regime.nome} — custo mensal total`,
          regime.total === null ? 'acima do limite' : fmtBRL(regime.total),
          true
        ));
      }
      const elegiveis = regimes.filter((r) => r.total !== null);
      const menor = elegiveis.reduce((a, b) => (b.total < a.total ? b : a), elegiveis[0]);
      linhas.push(linha('Menor custo estimado', `${menor.nome}: ${fmtBRL(menor.total)}/mês`, true));
      return resultado(linhas, `Menor custo mensal — ${menor.nome}`, menor.total, avisos);
    },
  },

  // ===== Folha e RH / Salário e preço =====
  {
    id: 'salario-liquido',
    grupo: 'Salário e preço',
    titulo: 'Salário líquido',
    descricao: 'Do bruto ao líquido: INSS progressivo, IRRF 2026 com a redução da Lei 15.270/2025 e outros descontos.',
    fonte: 'Portaria MPS/MF nº 13/2026 (INSS); tabela IRRF mensal e Lei nº 15.270/2025.',
    selo: SELO,
    campos: [
      moeda('bruto', 'Salário bruto', 0, 'Salário antes dos descontos.'),
      numero('dependentes', 'Dependentes', 0, 'Cada dependente deduz R$ 189,59 da base do IRRF.', false),
      moeda('outros', 'Outros descontos', 0, 'Plano de saúde, vale, consignado etc. — aparece em linha própria.', false),
    ],
    calcular(valores) {
      const avisos = [];
      const bruto = num(valores, 'bruto', avisos, 'Salário bruto');
      const dependentes = num(valores, 'dependentes', avisos, 'Dependentes');
      const outros = num(valores, 'outros', avisos, 'Outros descontos');
      avisoSalarioMinimo(bruto, avisos, 'Salário bruto');
      const d = salarioLiquido(bruto, dependentes, outros);
      const det = inssDetalhe2026(bruto);
      const linhas = [linha('Salário bruto', fmtBRL(d.bruto))];
      for (const f of det.faixas) {
        linhas.push(linha(`INSS ${fmtPctDec(f.aliquota)} sobre ${fmtBRL(f.base)}`, `− ${fmtBRL(f.valor)}`));
      }
      linhas.push(linha('INSS total', `− ${fmtBRL(d.inss)}`, true));
      linhas.push(...linhasIrrf(d.irrfDetalhe));
      if (d.outros > 0) linhas.push(linha('Outros descontos', `− ${fmtBRL(d.outros)}`));
      linhas.push(linha('Salário líquido', fmtBRL(d.liquido), true));
      return resultado(linhas, 'Salário líquido', d.liquido, avisos);
    },
  },
  {
    id: 'custo-funcionario',
    grupo: 'Folha e RH',
    titulo: 'Custo do funcionário',
    descricao: 'Custo mensal provisionado: salário, férias + 1/3, 13º, FGTS e CPP conforme o regime da empresa.',
    fonte: 'FGTS 8%; provisões de férias+1/3 (11,11%) e 13º (8,33%); CPP: MEI 3%, Simples no DAS, Anexo IV 20%+RAT, Presumido ≈27,8%.',
    selo: SELO,
    campos: [
      moeda('salario', 'Salário mensal', 1621, 'Salário bruto do funcionário.'),
      selecao('regime', 'Regime da empresa', 'simples', 'Define a CPP (contribuição patronal) fora do DAS.', OPCOES_REGIME_CPP),
      selecao('rat', 'RAT (só Anexo IV)', '2', 'Risco do ambiente de trabalho: 1%, 2% ou 3%.', OPCOES_RAT, false),
    ],
    calcular(valores) {
      const avisos = [];
      const salario = num(valores, 'salario', avisos, 'Salário');
      avisoSalarioMinimo(salario, avisos);
      const regime = sel(valores, 'regime', 'simples');
      const rat = parseNumero(sel(valores, 'rat', '2'));
      const d = custoFuncionario(salario, regime, rat);
      const linhas = [
        linha('Salário mensal', fmtBRL(d.salario)),
        linha('Provisão de férias + 1/3 (11,11%)', fmtBRL(d.ferias)),
        linha('Provisão de 13º salário (8,33%)', fmtBRL(d.decimo)),
        linha('Base dos encargos (salário + provisões)', fmtBRL(d.baseEncargos)),
        linha('FGTS (8% sobre salário + provisões)', fmtBRL(d.fgts)),
        linha(`CPP (${fmtPctDec(d.cppAliquota)} sobre salário + provisões)`, fmtBRL(d.cpp), true),
        linha('Custo mensal provisionado', fmtBRL(d.custoTotal), true),
        linha('Custo anual provisionado (12 meses)', fmtBRL(d.custoTotal * 12)),
      ];
      if (regime === 'simples') avisos.push('Simples Anexos I, II, III e V: a CPP já está dentro do DAS — por isso aparece R$ 0,00 fora dele.');
      if (regime === 'anexoIV') avisos.push(`Anexo IV: CPP de 20% + RAT de ${fmtNum(rat, 0)}% = ${fmtPctDec(d.cppAliquota)} recolhida fora do DAS, sobre salário + provisões.`);
      if (regime === 'presumido') avisos.push('Presumido: CPP aproximada de 27,8% (20% + RAT + terceiros) — o percentual exato varia por atividade (FPAS).');
      avisos.push('Não inclui vale-transporte, vale-refeição, plano de saúde nem multa rescisória do FGTS.');
      return resultado(linhas, 'Custo mensal do funcionário', d.custoTotal, avisos);
    },
  },
  {
    id: 'intermitente',
    grupo: 'Folha e RH',
    titulo: 'Intermitente × mensalista × horista',
    descricao: 'Custo da hora do intermitente (hora + DSR + férias + 13º + FGTS/CPP), custo no ritmo mensal e mensalista equivalente.',
    fonte: 'CLT, art. 452-A: hora não inferior ao salário mínimo/hora, com DSR, férias+1/3 e 13º proporcionais pagos a cada convocação.',
    selo: SELO,
    campos: [
      moeda('salarioRef', 'Salário de referência mensal', 1621, 'Salário mensal da função (padrão: salário mínimo de 2026).'),
      numero('horasSemana', 'Horas por semana (ritmo de convocação)', 10, 'Para estimar o custo no ritmo mensal (× 4,333 semanas).'),
      selecao('divisor', 'Divisor mensal (horas)', '220', '220 = 44h/semana; 210 e 200 para jornadas menores.', [
        { valor: '220', label: '220 horas' },
        { valor: '210', label: '210 horas' },
        { valor: '200', label: '200 horas' },
      ]),
      selecao('regime', 'Regime da empresa', 'mei', 'Define a CPP sobre a remuneração do intermitente.', OPCOES_REGIME_CPP),
      selecao('rat', 'RAT (só Anexo IV)', '2', 'Risco do ambiente de trabalho: 1%, 2% ou 3%.', OPCOES_RAT, false),
    ],
    calcular(valores) {
      const avisos = [];
      const salarioRef = num(valores, 'salarioRef', avisos, 'Salário de referência');
      const horasSemana = num(valores, 'horasSemana', avisos, 'Horas por semana');
      avisoSalarioMinimo(salarioRef, avisos, 'Salário de referência');
      const divisor = parseNumero(sel(valores, 'divisor', '220')) || 220;
      const regime = sel(valores, 'regime', 'mei');
      const rat = parseNumero(sel(valores, 'rat', '2'));
      const d = custoHoraIntermitente({ salarioRef, divisor, regime, rat });
      const horasMes = horasSemana * 4.333;
      const custoRitmoMensal = r2(d.custoHora * horasMes);
      const remuneracaoMensal = r2(d.remuneracao * horasMes);
      const mensalista = custoFuncionario(salarioRef, regime, rat);
      const linhas = [
        linha(`Valor da hora (${fmtBRL(salarioRef)} ÷ ${fmtNum(divisor, 0)})`, fmtBRL(d.hora)),
        linha('DSR (hora ÷ 6)', fmtBRL(d.dsr)),
        linha('Remuneração por hora (hora + DSR)', fmtBRL(d.remuneracao), true),
        linha('Férias + 1/3 proporcionais (remuneração ÷ 9)', fmtBRL(d.ferias)),
        linha('13º proporcional (remuneração ÷ 12)', fmtBRL(d.decimo)),
        linha('Base dos encargos (remuneração + férias + 13º)', fmtBRL(d.baseEncargos)),
        linha('FGTS (8% da base)', fmtBRL(d.fgts)),
        linha(`CPP (${fmtPctDec(d.cppAliquota)} da base)`, fmtBRL(d.cpp)),
        linha('Custo total por hora convocada', fmtBRL(d.custoHora), true),
        linha(`Horas no mês no ritmo informado (${fmtNum(horasSemana, 1)}h/semana × 4,333)`, `${fmtNum(horasMes, 1)} h`),
        linha('Remuneração do trabalhador nesse ritmo (sem encargos)', fmtBRL(remuneracaoMensal)),
        linha('Custo da empresa nesse ritmo mensal', fmtBRL(custoRitmoMensal), true),
        linha('Mensalista equivalente — custo mensal provisionado', fmtBRL(mensalista.custoTotal), true),
        linha('Horista (só hora + DSR, sem provisões/encargos) por hora', fmtBRL(d.remuneracao)),
      ];
      avisos.push('Componentes exibidos arredondados em centavos; o custo/hora é calculado sem arredondar no meio (MEI, R$ 1.621,00 ÷ 220 = R$ 11,40/h).');
      return resultado(linhas, 'Custo por hora do intermitente', d.custoHora, avisos, `${fmtBRL(d.custoHora)}/h`);
    },
  },
  {
    id: 'ferias',
    grupo: 'Folha e RH',
    titulo: 'Férias + 1/3',
    descricao: 'Valor bruto e líquido das férias com o terço constitucional, INSS e IRRF sobre o total.',
    fonte: 'CF/1988, art. 7º, XVII; CLT, arts. 129 a 153; INSS/IRRF 2026 sobre férias + 1/3.',
    selo: SELO,
    campos: [
      moeda('salario', 'Salário mensal', 0, 'Salário bruto (com médias de variáveis, se houver).'),
      numero('dias', 'Dias de férias (até 30)', 30, 'Dias gozados — máximo de 30 por período aquisitivo.'),
      numero('dependentes', 'Dependentes', 0, 'Cada dependente deduz R$ 189,59 da base do IRRF.', false),
    ],
    calcular(valores) {
      const avisos = [];
      const salario = num(valores, 'salario', avisos, 'Salário');
      let dias = num(valores, 'dias', avisos, 'Dias de férias');
      if (dias > 30) { avisos.push('Dias de férias acima de 30 — limitado a 30.'); dias = 30; }
      const dependentes = num(valores, 'dependentes', avisos, 'Dependentes');
      avisoSalarioMinimo(salario, avisos);
      const d = feriasLiquido(salario, dias, dependentes);
      const linhas = [
        linha(`Férias (${fmtNum(dias, 0)} dias)`, fmtBRL(d.baseFerias)),
        linha('Terço constitucional (1/3)', fmtBRL(d.terco)),
        linha('Total bruto das férias', fmtBRL(d.bruto), true),
        linha('INSS sobre o total', `− ${fmtBRL(d.inss)}`),
        ...linhasIrrf(d.irrfDetalhe),
        linha('Férias líquidas', fmtBRL(d.liquido), true),
      ];
      avisos.push('Pagamento até 2 dias antes do início das férias (CLT, art. 145). Abono pecuniário (venda de 10 dias) não incluído.');
      return resultado(linhas, 'Férias líquidas', d.liquido, avisos);
    },
  },
  {
    id: 'decimo-terceiro',
    grupo: 'Folha e RH',
    titulo: '13º salário proporcional',
    descricao: '13º pelos meses trabalhados: 1ª parcela sem descontos e INSS/IRRF só na 2ª parcela.',
    fonte: 'Lei nº 4.090/1962 e Lei nº 4.749/1965; INSS/IRRF 2026 sobre o total do 13º.',
    selo: SELO,
    campos: [
      moeda('salario', 'Salário mensal', 0, 'Salário bruto (com médias de variáveis, se houver).'),
      numero('meses', 'Meses trabalhados no ano (até 12)', 12, 'Mês com 15 dias ou mais conta como mês inteiro.'),
      numero('dependentes', 'Dependentes', 0, 'Cada dependente deduz R$ 189,59 da base do IRRF.', false),
    ],
    calcular(valores) {
      const avisos = [];
      const salario = num(valores, 'salario', avisos, 'Salário');
      let meses = num(valores, 'meses', avisos, 'Meses trabalhados');
      if (meses > 12) { avisos.push('Meses acima de 12 — limitado a 12.'); meses = 12; }
      const dependentes = num(valores, 'dependentes', avisos, 'Dependentes');
      avisoSalarioMinimo(salario, avisos);
      const d = decimoTerceiro(salario, meses, dependentes);
      const linhas = [
        linha(`13º bruto (${fmtNum(meses, 0)}/12 do salário)`, fmtBRL(d.bruto), true),
        linha('1ª parcela (metade, sem descontos)', fmtBRL(d.primeiraParcela), true),
        linha('INSS sobre o total (descontado na 2ª parcela)', `− ${fmtBRL(d.inss)}`),
        ...linhasIrrf(d.irrfDetalhe),
        linha('2ª parcela líquida', fmtBRL(d.segundaParcela), true),
        linha('Total líquido do 13º', fmtBRL(d.liquidoTotal), true),
      ];
      avisos.push('1ª parcela entre fevereiro e 30 de novembro; 2ª parcela até 20 de dezembro.');
      return resultado(linhas, 'Total líquido do 13º', d.liquidoTotal, avisos);
    },
  },
  {
    id: 'rescisao',
    grupo: 'Folha e RH',
    titulo: 'Rescisão sem justa causa',
    descricao: 'Verbas rescisórias com aviso prévio proporcional, férias e 13º proporcionais e multa de 40% do FGTS.',
    fonte: 'CLT, art. 477 e seguintes; aviso prévio proporcional: Lei nº 12.506/2011 (30 + 3 dias/ano, teto de 90).',
    selo: SELO,
    campos: [
      moeda('salario', 'Salário mensal', 0, 'Último salário bruto.'),
      numero('diasMes', 'Dias trabalhados no mês da rescisão', 15, 'Para o saldo de salário (salário ÷ 30 × dias).'),
      numero('anosServico', 'Anos completos de serviço', 0, 'Define o aviso prévio: 30 + 3 dias por ano, até 90.'),
      numero('avisoDias', 'Aviso prévio em dias (0 = automático)', 0, 'Deixe 0 para calcular pelos anos de serviço; informe para sobrescrever.', false),
      numero('mesesFerias', 'Meses de férias proporcionais', 0, 'Meses do período aquisitivo atual (até 12).'),
      numero('meses13', 'Meses de 13º proporcional', 0, 'Meses trabalhados no ano da rescisão (até 12).'),
      moeda('saldoFgts', 'Saldo do FGTS', 0, 'Saldo para fins rescisórios (extrato do FGTS).', false),
      numero('dependentes', 'Dependentes', 0, 'Cada dependente deduz R$ 189,59 da base do IRRF.', false),
    ],
    calcular(valores) {
      const avisos = [];
      const salario = num(valores, 'salario', avisos, 'Salário');
      avisoSalarioMinimo(salario, avisos);
      const d = rescisao({
        salario,
        diasMes: num(valores, 'diasMes', avisos, 'Dias no mês'),
        anosServico: num(valores, 'anosServico', avisos, 'Anos de serviço'),
        avisoDias: num(valores, 'avisoDias', avisos, 'Aviso prévio em dias'),
        mesesFerias: num(valores, 'mesesFerias', avisos, 'Meses de férias'),
        meses13: num(valores, 'meses13', avisos, 'Meses de 13º'),
        saldoFgts: num(valores, 'saldoFgts', avisos, 'Saldo do FGTS'),
        dependentes: num(valores, 'dependentes', avisos, 'Dependentes'),
      });
      const linhas = [
        linha(`Saldo de salário (${fmtNum(d.diasMes, 0)} dias)`, fmtBRL(d.saldoSalario)),
        linha(`Aviso prévio indenizado (${fmtNum(d.avisoDias, 0)} dias${d.avisoAutomatico ? ', automático' : ', informado'})`, fmtBRL(d.avisoPrevio)),
        linha(`Férias proporcionais (${fmtNum(d.mesesFerias, 0)}/12)`, fmtBRL(d.feriasProp)),
        linha('Terço das férias proporcionais', fmtBRL(d.tercoFerias)),
        linha(`13º proporcional (${fmtNum(d.meses13, 0)}/12)`, fmtBRL(d.decimoProp)),
        linha('Multa de 40% sobre o saldo do FGTS', fmtBRL(d.multaFgts)),
        linha('Total bruto da rescisão', fmtBRL(d.bruto), true),
        linha(`Base de INSS/IRRF (saldo + 13º = ${fmtBRL(d.baseTributavel)})`, fmtBRL(d.baseTributavel)),
        linha('INSS (só sobre saldo + 13º)', `− ${fmtBRL(d.inss)}`),
        ...linhasIrrf(d.irrfDetalhe),
        linha('Total líquido da rescisão', fmtBRL(d.liquido), true),
      ];
      avisos.push('Aviso prévio indenizado e férias indenizadas (+1/3) são isentos de INSS e IRRF; a multa do FGTS também não sofre desconto.');
      avisos.push('Não inclui férias vencidas, saque do saldo do FGTS nem seguro-desemprego. Prazo de pagamento: até 10 dias do término do contrato.');
      return resultado(linhas, 'Total líquido da rescisão', d.liquido, avisos);
    },
  },
  {
    id: 'horas-extras-noturno',
    grupo: 'Folha e RH',
    titulo: 'Horas extras e adicional noturno',
    descricao: 'HE de 50% e 100%, adicional noturno de 20% com hora reduzida e reflexo no DSR.',
    fonte: 'CLT, arts. 59, 73 e 75: hora noturna de 52min30s (× 60/52,5); reflexo no DSR: Lei nº 605/1949.',
    selo: SELO,
    campos: [
      moeda('salario', 'Salário mensal', 0, 'Salário bruto base do valor da hora.'),
      selecao('divisor', 'Divisor mensal (horas)', '220', '220 = 44h/semana; 200 = 40h; 180 = 36h.', [
        { valor: '220', label: '220 horas (44h/semana)' },
        { valor: '200', label: '200 horas (40h/semana)' },
        { valor: '180', label: '180 horas (36h/semana)' },
      ]),
      numero('he50', 'Horas extras a 50% (quantidade)', 0, 'Horas extras em dias úteis.', false),
      numero('he100', 'Horas extras a 100% (quantidade)', 0, 'Horas extras em domingos/feriados.', false),
      numero('horasNoturnas', 'Horas noturnas de relógio (22h–5h)', 0, 'Convertidas p/ hora reduzida: × 60/52,5.', false),
      numero('diasUteis', 'Dias úteis do mês', 25, 'Para o reflexo no DSR.'),
      numero('repousos', 'Dias de repouso do mês', 5, 'Domingos e feriados do mês, para o reflexo no DSR.'),
    ],
    calcular(valores) {
      const avisos = [];
      const salario = num(valores, 'salario', avisos, 'Salário');
      avisoSalarioMinimo(salario, avisos);
      const divisor = parseNumero(sel(valores, 'divisor', '220')) || 220;
      const he50 = num(valores, 'he50', avisos, 'Horas extras a 50%');
      const he100 = num(valores, 'he100', avisos, 'Horas extras a 100%');
      const noturnasRelogio = num(valores, 'horasNoturnas', avisos, 'Horas noturnas');
      const diasUteis = Math.max(num(valores, 'diasUteis', avisos, 'Dias úteis'), 1);
      const repousos = num(valores, 'repousos', avisos, 'Dias de repouso');
      const hora = salario / divisor;
      const valorHe50 = r2(hora * 1.5 * he50);
      const valorHe100 = r2(hora * 2 * he100);
      const noturnasReduzidas = noturnasRelogio * (60 / 52.5);
      const adicionalNoturno = r2(hora * 0.2 * noturnasReduzidas);
      const totalExtras = r2(valorHe50 + valorHe100 + adicionalNoturno);
      const reflexoDsr = r2((totalExtras / diasUteis) * repousos);
      const total = r2(totalExtras + reflexoDsr);
      const linhas = [
        linha(`Valor da hora (${fmtBRL(salario)} ÷ ${fmtNum(divisor, 0)})`, fmtBRL(hora)),
        linha(`Horas extras a 50% (${fmtNum(he50, 1)}h × ${fmtBRL(hora * 1.5)})`, fmtBRL(valorHe50)),
        linha(`Horas extras a 100% (${fmtNum(he100, 1)}h × ${fmtBRL(hora * 2)})`, fmtBRL(valorHe100)),
        linha(`Horas noturnas reduzidas (${fmtNum(noturnasRelogio, 1)}h de relógio × 60/52,5)`, `${fmtNum(noturnasReduzidas)} h`),
        linha('Adicional noturno (20% da hora × horas reduzidas)', fmtBRL(adicionalNoturno)),
        linha('Total de extras + adicional noturno', fmtBRL(totalExtras), true),
        linha(`Reflexo no DSR (extras ÷ ${fmtNum(diasUteis, 0)} dias úteis × ${fmtNum(repousos, 0)} repousos)`, fmtBRL(reflexoDsr)),
        linha('Total a pagar (extras + DSR)', fmtBRL(total), true),
      ];
      avisos.push('Adicional noturno calculado só sobre o adicional de 20% (a hora normal já está no salário). Hora extra noturna acumula HE + adicional — some as horas nos dois campos se for o caso.');
      return resultado(linhas, 'Total de horas extras + noturno + DSR', total, avisos);
    },
  },
  {
    id: 'vale-transporte',
    grupo: 'Folha e RH',
    titulo: 'Vale-transporte',
    descricao: 'Desconto do funcionário limitado a 6% do salário básico e custo restante do empregador.',
    fonte: 'Lei nº 7.418/1985 e Decreto nº 95.247/1987: desconto de até 6% do salário básico.',
    selo: SELO,
    campos: [
      moeda('salario', 'Salário básico mensal', 0, 'Salário base, sem adicionais.'),
      moeda('custoMensal', 'Custo mensal do transporte', 0, 'Passagens do mês (ida e volta × dias trabalhados).'),
    ],
    calcular(valores) {
      const avisos = [];
      const salario = num(valores, 'salario', avisos, 'Salário básico');
      const custo = num(valores, 'custoMensal', avisos, 'Custo mensal do transporte');
      avisoSalarioMinimo(salario, avisos, 'Salário básico');
      const d = valeTransporte(salario, custo);
      const linhas = [
        linha('Salário básico', fmtBRL(d.salario)),
        linha('6% do salário básico (teto do desconto)', fmtBRL(d.seisPorCento)),
        linha('Custo mensal do transporte', fmtBRL(d.custoMensal)),
        linha('Desconto do funcionário (menor entre 6% e custo)', fmtBRL(d.desconto), true),
        linha('Custo do empregador', fmtBRL(d.custoEmpregador), true),
      ];
      if (d.custoMensal <= d.seisPorCento) {
        avisos.push('Custo do transporte menor que 6% do salário: o funcionário arca com o custo integral e o empregador não complementa.');
      }
      return resultado(linhas, 'Desconto de vale-transporte', d.desconto, avisos);
    },
  },

  // ===== Salário e preço =====
  {
    id: 'bruto-liquido',
    grupo: 'Salário e preço',
    titulo: 'Salário bruto ↔ líquido (CLT e servidor)',
    descricao: 'Do bruto ao líquido e do líquido desejado ao bruto necessário, para CLT ou servidor público, com retenção automática pelas tabelas vigentes ou manual (alíquota ou valor).',
    fonte: 'INSS empregado 2026: Portaria Interministerial MPS/MF nº 13/2026 (progressivo 7,5% a 14%, teto R$ 8.475,55); IRRF mensal 2026: Receita Federal (desconto simplificado de R$ 607,20) com a redução da Lei nº 15.270/2025; servidor: RPPS com alíquota configurável (padrão 14%, ajuste ao seu regime). Tabelas vigentes em 23/12/2026.',
    selo: 'conferida em 23/12/2026',
    campos: [
      selecao('sentido', 'Sentido do cálculo', 'bruto-liquido', 'Bruto → líquido ou líquido desejado → bruto necessário.', [
        { valor: 'bruto-liquido', label: 'Salário bruto → líquido' },
        { valor: 'liquido-bruto', label: 'Líquido desejado → bruto necessário' },
      ]),
      moeda('valor', 'Valor (bruto ou líquido desejado)', 3000, 'Conforme o sentido escolhido acima.'),
      selecao('regime', 'Regime', 'clt', 'CLT: INSS progressivo e FGTS informativo. Servidor: RPPS configurável, sem FGTS.', [
        { valor: 'clt', label: 'CLT (INSS + IRRF)' },
        { valor: 'servidor', label: 'Servidor público (RPPS + IRRF)' },
      ]),
      selecao('modo', 'Retenção', 'automatico', 'Automática pelas tabelas vigentes ou manual, com suas alíquotas/valores.', [
        { valor: 'automatico', label: 'Automática (tabelas vigentes)' },
        { valor: 'manual', label: 'Manual (minhas alíquotas/valores)' },
      ]),
      percentual('aliquotaRpps', 'Alíquota do RPPS (servidor, automático)', 14, 'Ajuste à alíquota do seu regime próprio. Ignorada no CLT e no modo manual.', false),
      numero('dependentes', 'Dependentes', 0, 'Cada dependente deduz R$ 189,59 da base do IRRF (modo automático).', false),
      moeda('acrescimos', 'Acréscimos sem retenção', 0, 'Ex.: auxílio-alimentação, indenizações — somam ao líquido, sem INSS/IRRF.', false),
      moeda('outrosDescontos', 'Outros descontos', 0, 'Vale-transporte, pensão, plano de saúde, consignado etc. — linha livre.', false),
      percentual('manualPrevAliquota', 'Manual: INSS/RPPS — alíquota sobre o bruto', 0, 'Só no modo manual. Se informar o valor abaixo, ele prevalece.', false),
      moeda('manualPrevValor', 'Manual: INSS/RPPS — valor fixo', 0, 'Só no modo manual. Prevalece sobre a alíquota manual.', false),
      percentual('manualIrrfAliquota', 'Manual: IRRF — alíquota sobre o bruto', 0, 'Só no modo manual. Se informar o valor abaixo, ele prevalece.', false),
      moeda('manualIrrfValor', 'Manual: IRRF — valor fixo', 0, 'Só no modo manual. Prevalece sobre a alíquota manual.', false),
    ],
    calcular(valores) {
      const avisos = [];
      const sentido = sel(valores, 'sentido', 'bruto-liquido');
      const regime = sel(valores, 'regime', 'clt');
      const modo = sel(valores, 'modo', 'automatico');
      const valor = num(valores, 'valor', avisos, 'Valor');
      const opcoes = {
        regime, modo,
        aliquotaRpps: pct(valores, 'aliquotaRpps', avisos, 'Alíquota do RPPS'),
        dependentes: num(valores, 'dependentes', avisos, 'Dependentes'),
        acrescimos: num(valores, 'acrescimos', avisos, 'Acréscimos'),
        outrosDescontos: num(valores, 'outrosDescontos', avisos, 'Outros descontos'),
        manualPrevAliquota: pct(valores, 'manualPrevAliquota', avisos, 'Alíquota manual INSS/RPPS'),
        manualPrevValor: num(valores, 'manualPrevValor', avisos, 'Valor manual INSS/RPPS'),
        manualIrrfAliquota: pct(valores, 'manualIrrfAliquota', avisos, 'Alíquota manual IRRF'),
        manualIrrfValor: num(valores, 'manualIrrfValor', avisos, 'Valor manual IRRF'),
      };
      const d = sentido === 'liquido-bruto'
        ? liquidoParaBruto(valor, opcoes)
        : brutoParaLiquido({ ...opcoes, bruto: valor });
      if (regime === 'clt') avisoSalarioMinimo(d.bruto, avisos, 'Salário bruto');
      const nomePrev = regime === 'servidor' ? 'RPPS (previdência do servidor)' : 'INSS';
      const linhas = [];
      if (sentido === 'liquido-bruto') {
        linhas.push(linha('Líquido desejado', fmtBRL(valor)));
        linhas.push(linha('Salário bruto necessário', fmtBRL(d.bruto), true));
      } else {
        linhas.push(linha('Salário bruto', fmtBRL(d.bruto), true));
      }
      linhas.push(linha(
        `${nomePrev} — base ${fmtBRL(d.basePrevidencia)}, alíquota efetiva ${fmtPctDec(d.aliquotaEfetivaPrevidencia)}${modo === 'manual' ? ' (manual)' : regime === 'servidor' ? ` (RPPS ${fmtPct(opcoes.aliquotaRpps)})` : ' (tabela progressiva 2026)'}`,
        `− ${fmtBRL(d.previdencia)}`
      ));
      if (modo === 'automatico' && d.irrfDetalhe) {
        linhas.push(...linhasIrrf(d.irrfDetalhe));
      } else {
        linhas.push(linha(`IRRF (manual) — alíquota efetiva ${fmtPctDec(d.aliquotaEfetivaIrrf)} sobre o bruto`, `− ${fmtBRL(d.irrf)}`));
      }
      if (d.outrosDescontos > 0) linhas.push(linha('Outros descontos', `− ${fmtBRL(d.outrosDescontos)}`));
      linhas.push(linha(`Total de descontos (alíquota efetiva total ${fmtPctDec(d.aliquotaEfetivaTotal)})`, `− ${fmtBRL(d.totalDescontos)}`, true));
      if (d.acrescimos > 0) linhas.push(linha('Acréscimos sem retenção', `+ ${fmtBRL(d.acrescimos)}`));
      linhas.push(linha('Salário líquido', fmtBRL(d.liquido), true));
      if (regime === 'clt') {
        linhas.push(linha('FGTS do mês (8% do bruto — depósito do empregador, não desconta)', fmtBRL(d.fgtsInformativo)));
      }
      if (modo === 'manual' && opcoes.manualPrevAliquota === 0 && opcoes.manualPrevValor === 0
        && opcoes.manualIrrfAliquota === 0 && opcoes.manualIrrfValor === 0) {
        avisos.push('Modo manual com alíquotas e valores zerados: nenhuma retenção foi aplicada. Preencha os campos manuais ou volte para a retenção automática.');
      }
      if (regime === 'servidor' && modo === 'automatico') {
        avisos.push('RPPS calculado com alíquota única configurável sobre o bruto. Regimes com progressividade, teto ou base reduzida (verbas excluídas): ajuste a alíquota ou use o modo manual com o valor do contracheque.');
      }
      if (sentido === 'liquido-bruto') {
        avisos.push(`Conferência: com bruto de ${fmtBRL(d.bruto)}, o líquido calculado é ${fmtBRL(d.liquido)} — atinge o desejado de ${fmtBRL(valor)}${d.liquido > valor ? ` (sobra de ${fmtBRL(d.liquido - valor)} pelo arredondamento em centavos)` : ''}.`);
      }
      return sentido === 'liquido-bruto'
        ? resultado(linhas, 'Bruto necessário p/ o líquido desejado', d.bruto, avisos)
        : resultado(linhas, 'Salário líquido', d.liquido, avisos);
    },
  },
  {
    id: 'salario-hora',
    grupo: 'Salário e preço',
    titulo: 'Salário-hora (dois sentidos)',
    descricao: 'Converte salário mensal em valor da hora e valor da hora em salário mensal, pelo divisor da jornada.',
    fonte: 'Divisor mensal = horas semanais × 5 (44h/semana = 220h/mês).',
    selo: SELO,
    campos: [
      moeda('salarioMensal', 'Salário mensal', 1621, 'Para converter em valor da hora.'),
      moeda('valorHora', 'Valor da hora (opcional)', '', 'Preencha para converter de volta em salário mensal.', false),
      numero('horasSemana', 'Horas por semana', 44, 'Jornada semanal — divisor = horas × 5.'),
    ],
    calcular(valores) {
      const avisos = [];
      const mensal = num(valores, 'salarioMensal', avisos, 'Salário mensal');
      const valorHora = num(valores, 'valorHora', avisos, 'Valor da hora');
      const horasSemana = Math.max(num(valores, 'horasSemana', avisos, 'Horas por semana'), 1);
      avisoSalarioMinimo(mensal, avisos, 'Salário mensal');
      const divisor = horasSemana * 5;
      const hora = mensal / divisor;
      const linhas = [
        linha(`Divisor mensal (${fmtNum(horasSemana, 0)}h/semana × 5)`, `${fmtNum(divisor, 0)} h`),
        linha('Salário mensal informado', fmtBRL(mensal)),
        linha('Valor da hora (mensal ÷ divisor)', fmtBRL(hora), true),
        linha('Valor do dia (mensal ÷ 30)', fmtBRL(mensal / 30)),
      ];
      if (valorHora > 0) {
        linhas.push(linha('Valor da hora informado', fmtBRL(valorHora)));
        linhas.push(linha('Salário mensal equivalente (hora × divisor)', fmtBRL(valorHora * divisor), true));
      } else {
        avisos.push('Preencha o valor da hora para ver também a conversão hora → salário mensal.');
      }
      return resultado(linhas, 'Valor da hora', r2(hora), avisos, `${fmtBRL(hora)}/h`);
    },
  },
  {
    id: 'preco-venda',
    grupo: 'Salário e preço',
    titulo: 'Preço de venda (markup divisor)',
    descricao: 'Preço a partir do custo, impostos, taxas e margem desejada sobre o preço — com preço mínimo e markup.',
    fonte: 'Markup divisor: preço = custo ÷ (1 − (impostos + taxas + margem) ÷ 100).',
    selo: SELO,
    campos: [
      moeda('custo', 'Custo do produto/serviço', 0, 'Custo total unitário (mercadoria, insumos, mão de obra direta).'),
      percentual('impostos', 'Impostos sobre o preço', 6, 'Ex.: alíquota efetiva do Simples sobre a venda.', false),
      percentual('taxas', 'Taxas sobre o preço', 3, 'Cartão, marketplace, comissões etc.', false),
      percentual('margem', 'Margem de lucro desejada', 30, 'Lucro como percentual do preço de venda.', false),
    ],
    calcular(valores) {
      const avisos = [];
      const custo = num(valores, 'custo', avisos, 'Custo');
      const impostos = pct(valores, 'impostos', avisos, 'Impostos');
      const taxas = pct(valores, 'taxas', avisos, 'Taxas');
      const margem = pct(valores, 'margem', avisos, 'Margem');
      const soma = impostos + taxas + margem;
      if (soma >= 100) {
        avisos.push(`Impostos + taxas + margem somam ${fmtPct(soma)} — precisam somar menos de 100% do preço. Reduza algum percentual.`);
        return resultado(
          [linha('Custo', fmtBRL(custo)), linha('Soma dos percentuais', fmtPct(soma), true)],
          'Preço de venda', 0, avisos
        );
      }
      const preco = custo / (1 - soma / 100);
      const precoMinimo = impostos + taxas < 100 ? custo / (1 - (impostos + taxas) / 100) : 0;
      const lucro = preco * (margem / 100);
      const linhas = [
        linha('Custo', fmtBRL(custo)),
        linha(`Impostos (${fmtPct(impostos)} do preço)`, fmtBRL(preco * (impostos / 100))),
        linha(`Taxas (${fmtPct(taxas)} do preço)`, fmtBRL(preco * (taxas / 100))),
        linha(`Lucro (${fmtPct(margem)} do preço)`, fmtBRL(lucro), true),
        linha('Preço de venda', fmtBRL(preco), true),
        linha('Preço mínimo (margem zero, só custo + impostos + taxas)', fmtBRL(precoMinimo)),
        linha('Markup sobre o custo (preço ÷ custo)', custo > 0 ? `${fmtNum(preco / custo)}× (${fmtPct((preco / custo - 1) * 100)} sobre o custo)` : '—'),
      ];
      return resultado(linhas, 'Preço de venda', r2(preco), avisos);
    },
  },
  {
    id: 'ponto-equilibrio',
    grupo: 'Salário e preço',
    titulo: 'Ponto de equilíbrio',
    descricao: 'Faturamento mensal e diário necessário para cobrir os custos fixos, e quantas vendas isso significa.',
    fonte: 'Equilíbrio = custos fixos ÷ margem de contribuição; dia = mês ÷ 26 dias úteis.',
    selo: SELO,
    campos: [
      moeda('custosFixos', 'Custos fixos mensais', 0, 'Aluguel, salários, pró-labore, contas — tudo que não varia com a venda.'),
      percentual('margemContribuicao', 'Margem de contribuição', 40, 'Percentual do preço que sobra após custos variáveis e impostos da venda.'),
      moeda('ticketMedio', 'Ticket médio por venda', '', 'Valor médio de cada venda — para estimar o nº de vendas.', false),
    ],
    calcular(valores) {
      const avisos = [];
      const fixos = num(valores, 'custosFixos', avisos, 'Custos fixos');
      const margem = pct(valores, 'margemContribuicao', avisos, 'Margem de contribuição');
      const ticket = num(valores, 'ticketMedio', avisos, 'Ticket médio');
      if (margem <= 0) {
        avisos.push('Margem de contribuição zerada: sem margem, nenhum faturamento cobre os custos fixos.');
        return resultado([linha('Custos fixos mensais', fmtBRL(fixos))], 'Ponto de equilíbrio mensal', 0, avisos);
      }
      const equilibrio = fixos / (margem / 100);
      const porDia = equilibrio / 26;
      const linhas = [
        linha('Custos fixos mensais', fmtBRL(fixos)),
        linha('Margem de contribuição', fmtPct(margem)),
        linha('Ponto de equilíbrio mensal (faturamento)', fmtBRL(equilibrio), true),
        linha('Ponto de equilíbrio por dia (÷ 26 dias)', fmtBRL(porDia), true),
      ];
      if (ticket > 0) {
        const vendasMes = Math.ceil(equilibrio / ticket);
        linhas.push(linha('Ticket médio', fmtBRL(ticket)));
        linhas.push(linha('Vendas necessárias no mês (arredondado p/ cima)', `${fmtNum(vendasMes, 0)} vendas`, true));
        linhas.push(linha('Vendas necessárias por dia', `${fmtNum(Math.ceil(vendasMes / 26), 0)} vendas`));
      } else {
        avisos.push('Informe o ticket médio para ver quantas vendas por mês/dia atingem o equilíbrio.');
      }
      return resultado(linhas, 'Ponto de equilíbrio mensal', r2(equilibrio), avisos);
    },
  },
];

// ---------- testes aprovados ----------
function caso(nome, esperado, obtido, formatar = fmtBRL, tolerancia = 0.01) {
  return {
    nome,
    executar() {
      const ok = Math.abs(Number(obtido) - Number(esperado)) <= tolerancia;
      return { nome, esperado: formatar(esperado), obtido: formatar(obtido), ok };
    },
  };
}

export const TESTES = [
  caso('DAS MEI serviços 2026 = R$ 86,05', 86.05, dasMei('servicos')),
  caso('DAS MEI comércio 2026 = R$ 82,05', 82.05, dasMei('comercio')),
  caso('DAS MEI cargas 2026 = R$ 195,52', 195.52, dasMei('cargas')),
  caso('Salário R$ 3.000,00 — INSS = R$ 248,60', 248.6, salarioLiquido(3000, 0, 0).inss),
  caso('Salário R$ 3.000,00 — IRRF = R$ 0,00 (redução Lei 15.270/2025)', 0, salarioLiquido(3000, 0, 0).irrf),
  caso('Salário líquido de R$ 3.000,00 = R$ 2.751,40', 2751.4, salarioLiquido(3000, 0, 0).liquido),
  caso('Simples Anexo III, RBT12 R$ 300.000,00 — alíquota efetiva = 8,08%',
    8.08, simplesEfetiva('III', 300000).efetiva * 100, (v) => fmtPct(v)),
  caso('Simples Anexo III, receita do mês R$ 25.000,00 — DAS = R$ 2.020,00',
    2020, 25000 * simplesEfetiva('III', 300000).efetiva),
  {
    nome: 'Fator R: folha R$ 84.000,00 ÷ receita R$ 300.000,00 = 28,00% → Anexo III',
    executar() {
      const fr = fatorR(84000, 300000);
      return {
        nome: this.nome,
        esperado: '28,00% → Anexo III',
        obtido: `${fmtPctDec(fr)} → Anexo ${fr >= 0.28 ? 'III' : 'V'}`,
        ok: Math.abs(fr - 0.28) <= 0.0001 && fr >= 0.28,
      };
    },
  },
  caso('Férias salário R$ 3.000,00, 30 dias — bruto = R$ 4.000,00', 4000, feriasLiquido(3000, 30, 0).bruto),
  caso('Férias salário R$ 3.000,00, 30 dias — INSS = R$ 368,60', 368.6, feriasLiquido(3000, 30, 0).inss),
  caso('Férias salário R$ 3.000,00, 30 dias — líquido = R$ 3.631,40', 3631.4, feriasLiquido(3000, 30, 0).liquido),
  caso('13º salário R$ 3.000,00, 12 meses — 1ª parcela = R$ 1.500,00', 1500, decimoTerceiro(3000, 12, 0).primeiraParcela),
  caso('13º salário R$ 3.000,00, 12 meses — INSS = R$ 248,60', 248.6, decimoTerceiro(3000, 12, 0).inss),
  caso('13º salário R$ 3.000,00, 12 meses — 2ª parcela líquida = R$ 1.251,40', 1251.4, decimoTerceiro(3000, 12, 0).segundaParcela),
  caso('Vale-transporte salário R$ 2.000,00, custo R$ 300,00 — desconto = R$ 120,00',
    120, valeTransporte(2000, 300).desconto),
  caso('Vale-transporte salário R$ 2.000,00, custo R$ 300,00 — empregador = R$ 180,00',
    180, valeTransporte(2000, 300).custoEmpregador),
  // Composição: hora 7,37 + DSR 1,23 = remuneração 8,60; férias+1/3 ≈ 0,96;
  // 13º ≈ 0,72; base ≈ 10,27; FGTS 8% ≈ 0,82; CPP MEI 3% ≈ 0,31.
  // Somando sem arredondar no meio, o total fecha em R$ 11,40/h (tolerância de R$ 0,01).
  caso('Intermitente MEI, salário ref. R$ 1.621,00 ÷ 220 — custo/hora = R$ 11,40',
    11.4, custoHoraIntermitente({ salarioRef: 1621, divisor: 220, regime: 'mei' }).custoHora),
  caso('Rescisão (salário R$ 3.000,00, 15 dias, 2 anos, 6m férias, 6m 13º, FGTS R$ 5.000,00) — bruto = R$ 10.600,00',
    10600, rescisao({ salario: 3000, diasMes: 15, anosServico: 2, mesesFerias: 6, meses13: 6, saldoFgts: 5000 }).bruto),
  caso('Rescisão (mesmo caso) — INSS = R$ 248,60 (só saldo + 13º)',
    248.6, rescisao({ salario: 3000, diasMes: 15, anosServico: 2, mesesFerias: 6, meses13: 6, saldoFgts: 5000 }).inss),
  caso('Rescisão (mesmo caso) — líquido = R$ 10.351,40',
    10351.4, rescisao({ salario: 3000, diasMes: 15, anosServico: 2, mesesFerias: 6, meses13: 6, saldoFgts: 5000 }).liquido),
  caso('Carnê-leão receita R$ 6.000,00, despesas R$ 1.000,00 — INSS = R$ 1.200,00 (20% da receita)',
    1200, carneLeao({ receita: 6000, despesas: 1000, dependentes: 0 }).inss),
  caso('Pró-labore R$ 2.000,00 + lucros R$ 60.000,00 — retenção sobre lucros = R$ 6.000,00',
    6000, proLaboreLucros({ proLabore: 2000, lucros: 60000 }).retencaoLucros),
  caso('Custo funcionário Anexo IV, salário R$ 2.000,00, RAT 2% — CPP 22% sobre salário+provisões = R$ 525,56',
    525.56, custoFuncionario(2000, 'anexoIV', 2).cpp),
  // Bruto ↔ líquido (conferidos à mão com as tabelas 2026)
  caso('Bruto→líquido CLT salário mínimo R$ 1.621,00 — INSS 7,5% = R$ 121,57, IRRF R$ 0,00',
    121.57, brutoParaLiquido({ bruto: 1621 }).previdencia),
  caso('Bruto→líquido CLT salário mínimo R$ 1.621,00 — líquido = R$ 1.499,43',
    1499.43, brutoParaLiquido({ bruto: 1621 }).liquido),
  caso('Bruto→líquido CLT R$ 10.000,00 (acima do teto) — INSS limitado = R$ 988,09',
    988.09, brutoParaLiquido({ bruto: 10000 }).previdencia),
  caso('Bruto→líquido CLT R$ 10.000,00 — IRRF = R$ 1.569,55 e líquido = R$ 7.442,36',
    7442.36, brutoParaLiquido({ bruto: 10000 }).liquido),
  caso('Bruto→líquido CLT R$ 10.000,00 — FGTS informativo 8% = R$ 800,00 (não desconta)',
    800, brutoParaLiquido({ bruto: 10000 }).fgtsInformativo),
  caso('Bruto→líquido servidor R$ 5.000,00, RPPS 14% = R$ 700,00, IRRF zerado pela Lei 15.270/2025',
    4300, brutoParaLiquido({ bruto: 5000, regime: 'servidor', aliquotaRpps: 14 }).liquido),
  caso('Bruto→líquido servidor R$ 8.000,00, RPPS 14% — líquido = R$ 5.896,73',
    5896.73, brutoParaLiquido({ bruto: 8000, regime: 'servidor', aliquotaRpps: 14 }).liquido),
  caso('Bruto→líquido manual: bruto R$ 4.000,00, prev. 10%, IRRF fixo R$ 150,00, outros R$ 100,00, acréscimos R$ 200,00 — líquido = R$ 3.550,00',
    3550, brutoParaLiquido({ bruto: 4000, modo: 'manual', manualPrevAliquota: 10, manualIrrfValor: 150, outrosDescontos: 100, acrescimos: 200 }).liquido),
  caso('Líquido→bruto CLT: líquido desejado R$ 2.751,40 — bruto necessário = R$ 3.000,00',
    3000, liquidoParaBruto(2751.4).bruto),
  caso('Líquido→bruto CLT: conferência de volta — bruto R$ 3.000,00 gera líquido R$ 2.751,40',
    2751.4, liquidoParaBruto(2751.4).liquido),
  caso('Líquido→bruto servidor RPPS 14%: líquido desejado R$ 4.300,00 — bruto = R$ 5.000,00',
    5000, liquidoParaBruto(4300, { regime: 'servidor', aliquotaRpps: 14 }).bruto),
  caso('Líquido→bruto CLT: líquido desejado R$ 5.000,00 — bruto = R$ 6.054,27, líquido de volta = R$ 5.000,00',
    5000, liquidoParaBruto(5000).liquido),
];

// ---------- interface ----------
const CSS = `
.calc-wrap{font:inherit;color:inherit}
.calc-busca{width:100%;box-sizing:border-box;padding:.8rem 1rem;border:2px solid var(--verde,#14532d);border-radius:12px;font:inherit;font-size:1.05rem;background:#fff;color:inherit}
.calc-atalhos{margin:1rem 0 .2rem}
.calc-atalhos h3{margin:.8rem 0 .45rem;font-size:1rem;color:var(--verde,#14532d)}
.calc-atalho{display:inline-block;margin:0 .45rem .5rem 0;padding:.55rem .85rem;border:1.5px solid var(--verde,#14532d);border-radius:999px;background:var(--verde-claro,#e7f2e9);color:var(--verde,#14532d);font:inherit;font-weight:700;cursor:pointer}
.calc-atalho:active{transform:scale(.98)}
.calc-vazio{opacity:.75;font-size:.92rem;margin:.2rem 0 .6rem}
.calc-grupo{margin:1.8rem 0 .7rem;padding:.65rem 1rem;border-radius:10px;background:var(--verde,#14532d);color:#fff;font-size:1.15rem;font-weight:800;letter-spacing:.02em;box-shadow:0 2px 6px rgba(20,83,45,.25)}
.calc-grupo .calc-grupo-qtd{float:right;font-size:.85rem;font-weight:600;opacity:.9}
.calc-titulo{font-size:1.08rem;font-weight:800;color:var(--texto,#1c2420);flex:1}
.calc-estrela{border:none;background:transparent;font-size:1.45rem;line-height:1;padding:.35rem .5rem;cursor:pointer;color:#b7c0b4;flex:none}
.calc-estrela[aria-pressed="true"]{color:#e8a100}
.calc-sem-resultado{padding:1rem;border:1.5px dashed var(--calc-borda,#d8dee6);border-radius:12px;text-align:center;opacity:.85}
.calc-card{border:1px solid var(--calc-borda,#d8dee6);border-left:6px solid var(--verde,#14532d);border-radius:12px;margin:.6rem 0;background:#fff;box-shadow:0 1px 4px rgba(28,36,32,.08)}
.calc-card>summary{cursor:pointer;padding:.9rem .6rem .9rem 1rem;display:flex;gap:.5rem;align-items:center;min-height:52px}
.calc-selo{font-size:.72rem;font-weight:500;border:1px solid var(--calc-borda,#d8dee6);border-radius:999px;padding:.1rem .55rem;opacity:.85}
.calc-corpo{padding:0 1rem 1rem}
.calc-desc{margin:.2rem 0 .4rem;opacity:.9}
.calc-fonte{font-size:.82rem;opacity:.75;margin:.2rem 0 1rem}
.calc-campos{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:.8rem}
.calc-campo label{display:block;font-weight:600;font-size:.9rem;margin-bottom:.25rem}
.calc-campo input,.calc-campo select{width:100%;box-sizing:border-box;padding:.55rem .65rem;border:1px solid var(--calc-borda,#c9d2dd);border-radius:8px;font:inherit;background:transparent;color:inherit}
.calc-ajuda{font-size:.78rem;opacity:.75;margin-top:.25rem}
.calc-acoes{display:flex;flex-wrap:wrap;gap:.6rem;margin:1rem 0 .4rem}
.calc-btn{border:1px solid var(--calc-acento,#0f766e);background:var(--calc-acento,#0f766e);color:#fff;border-radius:8px;padding:.55rem 1rem;font:inherit;font-weight:600;cursor:pointer}
.calc-btn-sec{background:transparent;color:var(--calc-acento,#0f766e)}
.calc-erro{color:#b42318;font-weight:600;margin:.6rem 0}
.calc-resultado{margin-top:.8rem}
.calc-linhas{width:100%;border-collapse:collapse}
.calc-linhas td{padding:.4rem .2rem;border-bottom:1px solid var(--calc-borda,#e4e9ef);vertical-align:top}
.calc-linhas td:last-child{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.calc-linhas tr.calc-destaque td{font-weight:700}
.calc-total{display:flex;justify-content:space-between;gap:1rem;margin-top:.8rem;padding:.8rem 1rem;border-radius:10px;background:var(--calc-acento,#0f766e);color:#fff;font-weight:700}
.calc-avisos{margin:.8rem 0 0;padding-left:1.2rem;font-size:.88rem}
.calc-tabela{margin-top:.8rem;overflow-x:auto}
.calc-tabela table{border-collapse:collapse;font-size:.88rem;margin:.4rem 0 1rem}
.calc-tabela th,.calc-tabela td{border:1px solid var(--calc-borda,#d8dee6);padding:.35rem .6rem;text-align:left}
.calc-testes{margin-top:2rem;border-top:2px solid var(--calc-borda,#d8dee6);padding-top:1rem}
.calc-testes ul{list-style:none;padding:0}
.calc-testes li{padding:.35rem 0;border-bottom:1px solid var(--calc-borda,#e4e9ef);font-size:.9rem}
.calc-ok{color:#067647;font-weight:700}
.calc-falha{color:#b42318;font-weight:700}
`;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function tabelaINSS() {
  let anterior = 0;
  const linhas = TABELA_INSS_2026.map((f) => {
    const faixa = anterior === 0 ? `Até ${fmtBRL(f.ate)}` : `De ${fmtBRL(anterior + 0.01)} até ${fmtBRL(f.ate)}`;
    anterior = f.ate;
    return `<tr><td>${faixa}</td><td>${fmtPctDec(f.aliquota, 1)}</td></tr>`;
  }).join('');
  return `<h4>INSS do empregado 2026 (progressivo) — Portaria MPS/MF nº 13/2026</h4>
    <table><thead><tr><th>Salário de contribuição</th><th>Alíquota</th></tr></thead><tbody>${linhas}</tbody></table>
    <p>Teto de ${fmtBRL(PARAMETROS2026.tetoInss)}; salário mínimo de ${fmtBRL(PARAMETROS2026.salarioMinimo)}.</p>`;
}
function tabelaIRRF() {
  let anterior = 0;
  const linhas = TABELA_IRRF_2026.map((f) => {
    const faixa = f.ate === Infinity ? `Acima de ${fmtBRL(anterior)}` : anterior === 0 ? `Até ${fmtBRL(f.ate)}` : `De ${fmtBRL(anterior + 0.01)} até ${fmtBRL(f.ate)}`;
    anterior = f.ate === Infinity ? anterior : f.ate;
    return `<tr><td>${faixa}</td><td>${fmtPctDec(f.aliquota, 1)}</td><td>${fmtBRL(f.parcela)}</td></tr>`;
  }).join('');
  return `<h4>IRRF mensal 2026</h4>
    <table><thead><tr><th>Base de cálculo</th><th>Alíquota</th><th>Parcela a deduzir</th></tr></thead><tbody>${linhas}</tbody></table>
    <p>Base = bruto − maior entre deduções legais e desconto simplificado de ${fmtBRL(PARAMETROS2026.descontoSimplificadoIrrf)};
    dependente: ${fmtBRL(PARAMETROS2026.deducaoDependente)}. Redução da Lei nº 15.270/2025: bruto até R$ 5.000,00 zera o imposto
    (teto de R$ 312,89); de R$ 5.000,00 a R$ 7.350,00, redução = 978,62 − 0,133145 × bruto.</p>`;
}
function tabelaSimples() {
  const cab = FAIXAS_SIMPLES.map((limite, i) => `<th>${i + 1}ª faixa<br>até ${fmtBRL(limite)}</th>`).join('');
  const linhas = Object.entries(ANEXOS_SIMPLES).map(([anexo, d]) => {
    const celulas = d.nominal.map((n, i) => `<td>${fmtPct(n)}<br><small>− ${fmtBRL(d.parcela[i])}</small></td>`).join('');
    return `<tr><th>Anexo ${anexo}</th>${celulas}</tr>`;
  }).join('');
  return `<h4>Simples Nacional — alíquota nominal e parcela a deduzir por faixa de RBT12 (LC nº 123/2006)</h4>
    <table><thead><tr><th>Anexo</th>${cab}</tr></thead><tbody>${linhas}</tbody></table>
    <p>Alíquota efetiva = (RBT12 × nominal − parcela) ÷ RBT12.</p>`;
}
function tabelaMEI() {
  const linhas = ['comercio', 'servicos', 'misto', 'cargas'].map((atv) => {
    const d = dasMeiDetalhe(atv);
    const nome = { comercio: 'Comércio/indústria', servicos: 'Serviços', misto: 'Misto', cargas: 'Cargas' }[atv];
    return `<tr><td>${nome}</td><td>${fmtBRL(d.inss)} (${fmtPctDec(d.aliquotaInss, 0)})</td><td>${fmtBRL(d.icms)}</td><td>${fmtBRL(d.iss)}</td><td><strong>${fmtBRL(d.total)}</strong></td></tr>`;
  }).join('');
  return `<h4>DAS do MEI 2026 (salário mínimo de ${fmtBRL(PARAMETROS2026.salarioMinimo)})</h4>
    <table><thead><tr><th>Atividade</th><th>INSS</th><th>ICMS</th><th>ISS</th><th>DAS mensal</th></tr></thead><tbody>${linhas}</tbody></table>
    <p>Limites de faturamento: R$ 81.000,00 (2026), R$ 110.000,00 (2027) e R$ 140.000,00 (2028), proporcionais aos meses de atividade.</p>`;
}
function tabelaAplicadaHTML(calc) {
  const mapa = {
    'das-mei': [tabelaMEI],
    'limite-mei': [tabelaMEI],
    'das-simples': [tabelaSimples],
    'fator-r': [tabelaSimples],
    'pro-labore-lucros': [tabelaIRRF],
    'carne-leao': [tabelaIRRF],
    'ibs-cbs': [() => `<h4>IBS/CBS — reduções da LC nº 214/2025 (projeção)</h4>
      <table><thead><tr><th>Setor</th><th>Redução</th></tr></thead><tbody>
      <tr><td>Regra geral</td><td>0% (alíquota cheia)</td></tr>
      <tr><td>Saúde e educação (Anexo III)</td><td>60%</td></tr>
      <tr><td>Cesta básica nacional</td><td>100% (alíquota zero)</td></tr></tbody></table>
      <p>Alíquota cheia de referência em definição — valores apenas para projeção.</p>`],
    'parcelamento': [() => `<h4>Parcelamento ordinário</h4><p>Até 60 parcelas (Tabela Price). Parcela mínima: R$ 50,00 para MEI e R$ 300,00 para ME/EPP.</p>`],
    'comparador-regimes': [tabelaMEI, tabelaSimples, tabelaIRRF],
    'salario-liquido': [tabelaINSS, tabelaIRRF],
    'custo-funcionario': [() => `<h4>Encargos por regime</h4>
      <table><thead><tr><th>Regime</th><th>CPP fora do DAS</th></tr></thead><tbody>
      <tr><td>MEI</td><td>3%</td></tr>
      <tr><td>Simples I, II, III e V</td><td>0% (CPP dentro do DAS)</td></tr>
      <tr><td>Simples Anexo IV</td><td>20% + RAT (1%, 2% ou 3%)</td></tr>
      <tr><td>Lucro Presumido</td><td>≈27,8% (20% + RAT + terceiros)</td></tr></tbody></table>
      <p>FGTS de 8% e provisões de férias+1/3 (11,11%) e 13º (8,33%) incidem em todos os regimes.</p>`],
    'intermitente': [tabelaINSS],
    'ferias': [tabelaINSS, tabelaIRRF],
    'decimo-terceiro': [tabelaINSS, tabelaIRRF],
    'rescisao': [tabelaINSS, tabelaIRRF],
    'horas-extras-noturno': [() => `<h4>Regras aplicadas</h4><p>Hora extra: +50% (dias úteis) e +100% (domingos/feriados).
      Adicional noturno: +20% sobre a hora, com hora reduzida de 52min30s (horas de relógio × 60/52,5).
      Reflexo no DSR = total de extras ÷ dias úteis × dias de repouso.</p>`],
    'vale-transporte': [() => `<h4>Vale-transporte</h4><p>Desconto do funcionário limitado a 6% do salário básico (Lei nº 7.418/1985); o empregador arca com o restante do custo.</p>`],
    'bruto-liquido': [tabelaINSS, tabelaIRRF, () => `<h4>Servidor público (RPPS)</h4>
      <p>Sem tabela única nacional: cada regime próprio tem sua alíquota (padrão de referência 14%),
      podendo ser progressiva e com base própria. Ajuste a alíquota do RPPS na calculadora ou use a
      retenção manual com os valores do contracheque. Servidor não tem FGTS. O IRRF é o mesmo do CLT.</p>
      <p>Retenção manual: o valor fixo informado prevalece sobre a alíquota manual (percentual do bruto).</p>`],
    'salario-hora': [() => `<h4>Divisor mensal</h4><p>Divisor = horas semanais × 5. Ex.: 44h/semana → 220h; 40h → 200h; 36h → 180h.</p>`],
    'preco-venda': [() => `<h4>Markup divisor</h4><p>Preço = custo ÷ (1 − (impostos + taxas + margem) ÷ 100). Impostos, taxas e margem são percentuais do preço, não do custo.</p>`],
    'ponto-equilibrio': [() => `<h4>Ponto de equilíbrio</h4><p>Faturamento de equilíbrio = custos fixos ÷ margem de contribuição. Equilíbrio diário = mensal ÷ 26 dias.</p>`],
  };
  const partes = mapa[calc.id] || [() => `<p>${esc(calc.fonte)}</p>`];
  return partes.map((fn) => fn()).join('');
}

function valorPadraoFormatado(campo) {
  if (campo.padrao === '' || campo.padrao === null || campo.padrao === undefined) return '';
  if (campo.tipo === 'moeda') return fmtBRL(parseNumero(campo.padrao));
  if (campo.tipo === 'percentual') return `${fmtNum(parseNumero(campo.padrao))}%`;
  if (campo.tipo === 'numero') return fmtNum(parseNumero(campo.padrao), Number.isInteger(parseNumero(campo.padrao)) ? 0 : 2);
  return String(campo.padrao);
}

export function renderCalculadoras(container, { aoVirarOS } = {}) {
  if (!container) return;
  if (typeof document !== 'undefined' && !document.getElementById('calculadoras-estilo')) {
    const style = document.createElement('style');
    style.id = 'calculadoras-estilo';
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const grupos = ['MEI e Simples', 'Impostos e PF', 'Folha e RH', 'Salário e preço'];
  const lerLista = (chave) => { try { const v = JSON.parse(localStorage.getItem(chave) || '[]'); return Array.isArray(v) ? v.filter((id) => CALCULADORAS.some((c) => c.id === id)) : []; } catch { return []; } };
  const favoritos = lerLista('gcs-calc-favoritos');
  const recentes = lerLista('gcs-calc-recentes');
  const atalhos = (ids) => ids.map((id) => {
    const c = CALCULADORAS.find((x) => x.id === id);
    return `<button type="button" class="calc-atalho" data-atalho="${esc(id)}">${esc(c.titulo)}</button>`;
  }).join('');
  let html = `<div class="calc-wrap">
    <input type="search" class="calc-busca" data-busca placeholder="Buscar calculadora… (ex.: férias, DAS, rescisão)" aria-label="Buscar calculadora">
    <div class="calc-atalhos" data-atalhos>
      <h3>★ Favoritos</h3>
      <div data-favoritos>${favoritos.length ? atalhos(favoritos) : '<p class="calc-vazio">Toque na estrela de uma calculadora para fixá-la aqui.</p>'}</div>
      <h3>Usadas recentemente</h3>
      <div data-recentes>${recentes.length ? atalhos(recentes) : '<p class="calc-vazio">As últimas calculadoras abertas aparecem aqui.</p>'}</div>
    </div>
    <p class="calc-sem-resultado" data-sem-resultado hidden>Nenhuma calculadora encontrada para essa busca.</p>`;
  for (const grupo of grupos) {
    const doGrupo = CALCULADORAS.filter((c) => c.grupo === grupo)
      .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
    html += `<h3 class="calc-grupo" data-grupo-titulo="${esc(grupo)}">${esc(grupo)}<span class="calc-grupo-qtd">${doGrupo.length}</span></h3>`;
    for (const calc of doGrupo) {
      const campos = calc.campos.map((campo) => {
        const idInput = `calc-${calc.id}-${campo.id}`;
        const controle = campo.tipo === 'select'
          ? `<select id="${idInput}" data-campo="${esc(campo.id)}">${campo.opcoes.map((o) =>
              `<option value="${esc(o.valor)}"${String(o.valor) === String(campo.padrao) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`
          : `<input id="${idInput}" data-campo="${esc(campo.id)}" type="text" inputmode="decimal"
               value="${esc(valorPadraoFormatado(campo))}" placeholder="${campo.tipo === 'moeda' ? 'R$ 0,00' : campo.tipo === 'percentual' ? '0,00%' : '0'}">`;
        return `<div class="calc-campo">
          <label for="${idInput}">${esc(campo.label)}${campo.obrigatorio ? ' *' : ''}</label>
          ${controle}
          ${campo.ajuda ? `<div class="calc-ajuda">${esc(campo.ajuda)}</div>` : ''}
        </div>`;
      }).join('');
      html += `<details class="calc-card" data-calc="${esc(calc.id)}" data-grupo="${esc(grupo)}">
        <summary><span class="calc-titulo">${esc(calc.titulo)}</span> <span class="calc-selo">${esc(calc.selo)}</span><button type="button" class="calc-estrela" data-estrela aria-pressed="${favoritos.includes(calc.id)}" aria-label="Favoritar ${esc(calc.titulo)}" title="Favoritar">${favoritos.includes(calc.id) ? '★' : '☆'}</button></summary>
        <div class="calc-corpo">
          <p class="calc-desc">${esc(calc.descricao)}</p>
          <p class="calc-fonte">Fonte: ${esc(calc.fonte)}</p>
          <div class="calc-campos">${campos}</div>
          <div class="calc-acoes">
            <button type="button" class="calc-btn" data-acao="calcular">Calcular</button>
            <button type="button" class="calc-btn calc-btn-sec" data-acao="tabela">Ver tabela aplicada</button>
          </div>
          <div class="calc-erro" data-erro hidden></div>
          <div class="calc-tabela" data-tabela hidden></div>
          <div class="calc-resultado" data-resultado></div>
        </div>
      </details>`;
    }
  }
  html += `<section class="calc-testes">
    <h3>Testes das calculadoras</h3>
    <p>Casos conferidos com os parâmetros de 2026 — rodam ao vivo no seu navegador.</p>
    <div class="calc-acoes"><button type="button" class="calc-btn calc-btn-sec" data-acao="testes">Rodar testes</button></div>
    <div data-lista-testes></div>
  </section></div>`;
  container.innerHTML = html;

  // Vitrine: busca sem acento/caixa, favoritos e recentes (localStorage)
  const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const salvarLista = (chave, lista) => { try { localStorage.setItem(chave, JSON.stringify(lista)); } catch { /* aparelho sem armazenamento */ } };
  const redesenharAtalhos = () => {
    const fav = lerLista('gcs-calc-favoritos');
    const rec = lerLista('gcs-calc-recentes');
    container.querySelector('[data-favoritos]').innerHTML = fav.length ? atalhos(fav)
      : '<p class="calc-vazio">Toque na estrela de uma calculadora para fixá-la aqui.</p>';
    container.querySelector('[data-recentes]').innerHTML = rec.length ? atalhos(rec)
      : '<p class="calc-vazio">As últimas calculadoras abertas aparecem aqui.</p>';
    ligarAtalhos();
  };
  const abrirCalc = (id) => {
    const card = container.querySelector(`[data-calc="${id}"]`);
    if (!card) return;
    card.hidden = false;
    card.open = true;
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const ligarAtalhos = () => container.querySelectorAll('[data-atalho]').forEach((b) =>
    b.addEventListener('click', () => abrirCalc(b.dataset.atalho)));
  ligarAtalhos();

  container.querySelector('[data-busca]').addEventListener('input', (e) => {
    const termo = semAcento(e.target.value.trim());
    let visiveis = 0;
    container.querySelectorAll('[data-calc]').forEach((card) => {
      const calc = CALCULADORAS.find((c) => c.id === card.dataset.calc);
      const bate = !termo || semAcento(`${calc.titulo} ${calc.grupo} ${calc.descricao}`).includes(termo);
      card.hidden = !bate;
      if (bate) visiveis += 1;
    });
    container.querySelectorAll('[data-grupo-titulo]').forEach((h) => {
      h.hidden = ![...container.querySelectorAll(`[data-grupo="${h.dataset.grupoTitulo}"]`)].some((c) => !c.hidden);
    });
    container.querySelector('[data-atalhos]').hidden = Boolean(termo);
    container.querySelector('[data-sem-resultado]').hidden = visiveis > 0;
  });

  container.querySelectorAll('[data-calc]').forEach((card) => {
    const estrela = card.querySelector('[data-estrela]');
    estrela.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      let fav = lerLista('gcs-calc-favoritos');
      fav = fav.includes(card.dataset.calc) ? fav.filter((id) => id !== card.dataset.calc) : [...fav, card.dataset.calc];
      salvarLista('gcs-calc-favoritos', fav);
      const ativo = fav.includes(card.dataset.calc);
      estrela.setAttribute('aria-pressed', String(ativo));
      estrela.textContent = ativo ? '★' : '☆';
      redesenharAtalhos();
    });
    card.addEventListener('toggle', () => {
      if (!card.open) return;
      const rec = [card.dataset.calc, ...lerLista('gcs-calc-recentes').filter((id) => id !== card.dataset.calc)].slice(0, 4);
      salvarLista('gcs-calc-recentes', rec);
      redesenharAtalhos();
    });
  });

  // Máscara de moeda/percentual ao sair do campo
  container.querySelectorAll('input[data-campo]').forEach((input) => {
    input.addEventListener('blur', () => {
      const card = input.closest('[data-calc]');
      const calc = CALCULADORAS.find((c) => c.id === card.dataset.calc);
      const campo = calc.campos.find((c) => c.id === input.dataset.campo);
      if (!input.value.trim()) return;
      const n = parseNumero(input.value);
      if (campo.tipo === 'moeda') input.value = fmtBRL(n);
      else if (campo.tipo === 'percentual') input.value = `${fmtNum(n)}%`;
      else if (campo.tipo === 'numero') input.value = fmtNum(n, Number.isInteger(n) ? 0 : 2);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        input.closest('[data-calc]').querySelector('[data-acao="calcular"]').click();
      }
    });
  });

  container.querySelectorAll('[data-calc]').forEach((card) => {
    const calc = CALCULADORAS.find((c) => c.id === card.dataset.calc);
    const erroEl = card.querySelector('[data-erro]');
    const tabelaEl = card.querySelector('[data-tabela]');
    const resultadoEl = card.querySelector('[data-resultado]');

    card.querySelector('[data-acao="tabela"]').addEventListener('click', () => {
      if (tabelaEl.hidden) {
        tabelaEl.innerHTML = tabelaAplicadaHTML(calc);
        tabelaEl.hidden = false;
      } else {
        tabelaEl.hidden = true;
      }
    });

    card.querySelector('[data-acao="calcular"]').addEventListener('click', () => {
      const valores = {};
      const faltando = [];
      let primeiroVazio = null;
      for (const campo of calc.campos) {
        const input = card.querySelector(`[data-campo="${campo.id}"]`);
        const bruto = input.value.trim();
        if (campo.tipo !== 'select' && bruto === '') {
          if (campo.obrigatorio) {
            faltando.push(campo.label);
            if (!primeiroVazio) primeiroVazio = input;
          } else {
            valores[campo.id] = 0;
          }
          continue;
        }
        valores[campo.id] = campo.tipo === 'select' ? bruto : parseNumero(bruto);
      }
      if (faltando.length > 0) {
        erroEl.textContent = faltando.map((label) => `Preencha ${label}`).join('; ') + '.';
        erroEl.hidden = false;
        resultadoEl.innerHTML = '';
        if (primeiroVazio) primeiroVazio.focus();
        return;
      }
      erroEl.hidden = true;
      let r;
      try {
        r = calc.calcular(valores);
      } catch (e) {
        erroEl.textContent = `Não foi possível calcular: ${e.message}`;
        erroEl.hidden = false;
        return;
      }
      const linhas = r.linhas.map((l) =>
        `<tr${l.destaque ? ' class="calc-destaque"' : ''}><td>${esc(l.label)}</td><td>${esc(l.valor)}</td></tr>`).join('');
      const avisos = r.avisos && r.avisos.length
        ? `<ul class="calc-avisos">${r.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '';
      resultadoEl.innerHTML = `
        <table class="calc-linhas"><tbody>${linhas}</tbody></table>
        <div class="calc-total"><span>${esc(r.total.label)}</span><span>${esc(r.total.valorFormatado)}</span></div>
        ${avisos}
        ${typeof aoVirarOS === 'function'
          ? '<div class="calc-acoes"><button type="button" class="calc-btn" data-acao="os">Virar ordem de serviço</button></div>'
          : ''}`;
      const btnOs = resultadoEl.querySelector('[data-acao="os"]');
      if (btnOs) {
        btnOs.addEventListener('click', () => aoVirarOS({ titulo: calc.titulo, valor: r.total.valorNumero }));
      }
    });
  });

  const rodarTestes = () => {
    const lista = container.querySelector('[data-lista-testes]');
    const resultados = TESTES.map((t) => t.executar());
    const aprovados = resultados.filter((r) => r.ok).length;
    lista.innerHTML = `<p><strong>${aprovados} de ${resultados.length} testes aprovados.</strong></p><ul>${
      resultados.map((r) =>
        `<li><span class="${r.ok ? 'calc-ok' : 'calc-falha'}">${r.ok ? '✓' : '✗'}</span> ${esc(r.nome)}<br>
         <small>Esperado: ${esc(r.esperado)} · Obtido: ${esc(r.obtido)}</small></li>`).join('')
    }</ul>`;
  };
  container.querySelector('[data-acao="testes"]').addEventListener('click', rodarTestes);
  rodarTestes();
}
