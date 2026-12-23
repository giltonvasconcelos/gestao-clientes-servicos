// Financeiro do cliente: resumos e avaliação de regime (funções puras).
// Lançamentos: {data:'AAAA-MM-DD', tipo:'entrada'|'saida', categoria, descricao, valor_centavos}

export const LIMITES_MEI = { 2026: 8100000, 2027: 11000000, 2028: 14000000 }; // centavos

const SIMPLES = {
  I:   [[180000,4,0],[360000,7.3,5940],[720000,9.5,13860],[1800000,10.7,22500],[3600000,14.3,87300],[4800000,19,378000]],
  II:  [[180000,4.5,0],[360000,7.8,5940],[720000,10,13860],[1800000,11.2,22500],[3600000,14.7,85500],[4800000,30,720000]],
  III: [[180000,6,0],[360000,11.2,9360],[720000,13.5,17640],[1800000,16,35640],[3600000,21,125640],[4800000,33,648000]],
  IV:  [[180000,4.5,0],[360000,9,8100],[720000,10.2,12420],[1800000,14,39780],[3600000,22,183780],[4800000,33,828000]],
  V:   [[180000,15.5,0],[360000,18,4500],[720000,19.5,9900],[1800000,20.5,17100],[3600000,23,62100],[4800000,30.5,540000]],
};

export function simplesEfetiva(anexo, rbt12Reais) {
  const tabela = SIMPLES[anexo] || SIMPLES.III;
  const faixa = tabela.findIndex(([teto]) => rbt12Reais <= teto);
  const i = faixa === -1 ? tabela.length - 1 : faixa;
  const [, nominal, parcela] = tabela[i];
  const efetiva = rbt12Reais > 0 ? Math.max(0, (rbt12Reais * nominal / 100 - parcela) / rbt12Reais) : nominal / 100;
  return { faixa: i + 1, nominal, parcela, efetiva };
}

const ehFaturamento = (l) => l.tipo === "entrada" && ["vendas", "servicos"].includes(l.categoria);

export function resumoAno(lancamentos, ano) {
  const doAno = lancamentos.filter((l) => Number(l.data.slice(0, 4)) === ano);
  const soma = (f) => doAno.filter(f).reduce((s, l) => s + l.valor_centavos, 0);
  const entradas = soma((l) => l.tipo === "entrada");
  const saidas = soma((l) => l.tipo === "saida");
  const faturamento = soma(ehFaturamento);
  const meses = Array.from({ length: 12 }, (_, m) => {
    const mm = String(m + 1).padStart(2, "0");
    const doMes = doAno.filter((l) => l.data.slice(5, 7) === mm);
    const e = doMes.filter((l) => l.tipo === "entrada").reduce((s, l) => s + l.valor_centavos, 0);
    const s = doMes.filter((l) => l.tipo === "saida").reduce((s, l) => s + l.valor_centavos, 0);
    const f = doMes.filter(ehFaturamento).reduce((x, l) => x + l.valor_centavos, 0);
    return { mes: m + 1, entradas: e, saidas: s, resultado: e - s, faturamento: f };
  });
  return { entradas, saidas, resultado: entradas - saidas, faturamento, meses };
}

export function ultimos12Meses(lancamentos, hoje = new Date()) {
  const limite = new Date(hoje.getFullYear(), hoje.getMonth() - 11, 1);
  const dentro = lancamentos.filter((l) => new Date(l.data + "T12:00:00") >= limite);
  const receita = dentro.filter(ehFaturamento).reduce((s, l) => s + l.valor_centavos, 0);
  const folha = dentro
    .filter((l) => l.tipo === "saida" && ["folha", "pro_labore"].includes(l.categoria))
    .reduce((s, l) => s + l.valor_centavos, 0);
  return { receita, folha };
}

// cliente: {tipo:'mei'|'empresa'|'pf', regime:string}
export function avaliarRegime(cliente, lancamentos, hoje = new Date()) {
  const ano = hoje.getFullYear();
  const r = resumoAno(lancamentos, ano);
  const linhas = [];
  let recomendacao = "";
  let nivel = "ok"; // ok | perto | estouro

  if (cliente.tipo === "mei") {
    const limite = LIMITES_MEI[ano] || LIMITES_MEI[2028];
    const pct = limite ? (r.faturamento / limite) * 100 : 0;
    const mesesDecorridos = hoje.getMonth() + 1;
    const mediaMensal = mesesDecorridos ? r.faturamento / mesesDecorridos : 0;
    const projecao = Math.round(mediaMensal * 12);
    linhas.push(
      { label: `Limite do MEI em ${ano}`, valor: limite },
      { label: "Faturamento bruto acumulado (vendas + serviços)", valor: r.faturamento },
      { label: "Percentual do limite usado", texto: pct.toFixed(1).replace(".", ",") + "%" },
      { label: "Quanto ainda pode faturar", valor: Math.max(0, limite - r.faturamento) },
      { label: "Projeção de fechamento no ritmo atual", valor: projecao },
    );
    if (r.faturamento > limite * 1.2) {
      nivel = "estouro";
      recomendacao = "Estouro acima de 20% do limite: desenquadramento retroativo a janeiro deste ano (LC 123/2006, art. 18-A). Migrar para ME no Simples Nacional já, com apuração retroativa.";
    } else if (r.faturamento > limite) {
      nivel = "estouro";
      recomendacao = "Limite estourado em até 20%: o desenquadramento vale a partir de janeiro do ano seguinte. Preparar a migração para ME no Simples Nacional.";
    } else if (pct >= 80 || projecao > limite) {
      nivel = "perto";
      recomendacao = "Perto do limite" + (projecao > limite ? " e a projeção indica estouro neste ano" : "") +
        ": acompanhar mês a mês e preparar a migração para ME no Simples Nacional (anexo conforme a atividade e o Fator R).";
    } else {
      recomendacao = "Dentro do limite do MEI. Manter o controle mensal de entradas para não estourar sem perceber.";
    }
    return { ano, resumo: r, linhas, recomendacao, nivel, pctLimite: pct };
  }

  // Empresa (Simples) ou PF: RBT12, anexo, Fator R
  const { receita, folha } = ultimos12Meses(lancamentos, hoje);
  const rbt12 = receita / 100;
  const fatorR = receita > 0 ? folha / receita : 0;
  const anexoSugerido = fatorR >= 0.28 ? "III" : "V";
  const ef = simplesEfetiva(anexoSugerido, rbt12);
  const dasEstimado = Math.round((receita / 12) * ef.efetiva);
  linhas.push(
    { label: "Receita bruta dos últimos 12 meses (RBT12)", valor: receita },
    { label: "Folha dos últimos 12 meses (salários + pró-labore)", valor: folha },
    { label: "Fator R (folha ÷ receita)", texto: (fatorR * 100).toFixed(1).replace(".", ",") + "%" },
    { label: "Anexo sugerido para serviços", texto: "Anexo " + anexoSugerido + (anexoSugerido === "III" ? " (Fator R ≥ 28%)" : " (Fator R < 28%)") },
    { label: `Alíquota efetiva (faixa ${ef.faixa})`, texto: (ef.efetiva * 100).toFixed(2).replace(".", ",") + "%" },
    { label: "DAS mensal estimado", valor: dasEstimado },
  );
  if (receita > 480000000) {
    nivel = "estouro";
    recomendacao = "Receita acima do teto do Simples Nacional (R$ 4,8 milhões): avaliar Lucro Presumido ou Real com o contador parceiro.";
  } else if (anexoSugerido === "V" && receita > 0) {
    const faltaFolha = Math.max(0, Math.round(receita * 0.28) - folha);
    nivel = "perto";
    recomendacao = `No Anexo V. Se a folha de 12 meses subir ${"R$ " + (faltaFolha / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} (pró-labore/contratação), o Fator R atinge 28% e a empresa cai para o Anexo III, bem mais barato.`;
  } else {
    recomendacao = "Enquadramento coerente com os números lançados. Revisar ao fechar o ano ou se a receita mudar de faixa.";
  }
  return { ano, resumo: r, linhas, recomendacao, nivel, pctLimite: null };
}
