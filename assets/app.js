import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_EMAIL, APP_VERSION } from "./config.js";
import { renderCalculadoras } from "./calculadoras.js";
import { avaliarRegime, resumoAno } from "./financeiro-cliente.js";

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const app = document.getElementById("app");
const menu = document.getElementById("menu");
document.getElementById("versao").textContent = "v" + APP_VERSION;

const brl = (centavos) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const parseMoeda = (txt) => {
  if (typeof txt === "number") return Math.round(txt * 100);
  const limpo = String(txt || "").replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", ".");
  const n = parseFloat(limpo);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dataBR = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const hojeISO = () => new Date().toISOString().slice(0, 10);

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.hidden = false;
  setTimeout(() => (t.hidden = true), 3600);
}
function erroSupabase(e) {
  const m = e?.message || String(e);
  if (/relation .* does not exist|Could not find the table/i.test(m))
    return "As tabelas ainda não foram criadas no Supabase. Rode supabase/schema.sql e supabase/seed-catalogo.sql no SQL Editor (docs/SETUP.md).";
  if (/JWT|session|auth/i.test(m)) return "Sessão expirada. Faça login de novo.";
  return m;
}

// ---------- PWA: instalação, atualização, conexão ----------
let promptInstalar = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); promptInstalar = e;
  document.getElementById("btn-instalar").hidden = false;
});
document.getElementById("btn-instalar").addEventListener("click", async () => {
  if (promptInstalar) { promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; }
  else alert("Para instalar:\n• Android/Chrome: menu ⋮ → Instalar aplicativo / Adicionar à tela inicial.\n• iPhone/Safari: Compartilhar → Adicionar à Tela de Início.\n• Computador/Chrome: ícone de instalação na barra de endereço.");
});
if (!window.matchMedia("(display-mode: standalone)").matches && /iphone|ipad/i.test(navigator.userAgent))
  document.getElementById("btn-instalar").hidden = false;

function atualizarConexao() {
  const off = !navigator.onLine;
  document.getElementById("aviso-offline").hidden = !off;
  document.getElementById("badge-conexao").hidden = !off;
}
window.addEventListener("online", atualizarConexao);
window.addEventListener("offline", atualizarConexao);
atualizarConexao();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").then((reg) => {
    reg.addEventListener("updatefound", () => {
      const novo = reg.installing;
      novo?.addEventListener("statechange", () => {
        if (novo.state === "installed" && navigator.serviceWorker.controller)
          document.getElementById("aviso-atualizacao").hidden = false;
      });
    });
    document.getElementById("btn-atualizar").addEventListener("click", () => {
      reg.waiting?.postMessage("SKIP_WAITING");
      setTimeout(() => location.reload(), 400);
    });
  }).catch(() => {});
}

// ---------- Sessão ----------
let usuario = null;
async function carregarSessao() {
  const { data } = await sb.auth.getSession();
  usuario = data.session?.user || null;
  const logado = !!usuario;
  menu.hidden = !logado;
  document.getElementById("btn-sair").hidden = !logado;
  return logado;
}
document.getElementById("btn-sair").addEventListener("click", async () => {
  await sb.auth.signOut(); usuario = null; location.hash = "#/login"; rotear();
});
const ehAdmin = () => usuario?.email === ADMIN_EMAIL;

// ---------- Roteador ----------
const rotas = {};
function rota(nome, fn) { rotas[nome] = fn; }
async function rotear() {
  const hash = location.hash.replace(/^#\//, "") || "painel";
  const [nome, param] = hash.split("/");
  document.querySelectorAll(".menu a").forEach((a) =>
    a.classList.toggle("ativo", a.getAttribute("href") === "#/" + nome));
  if (nome === "portal") return telaPortal(param);
  await carregarSessao();
  if (!usuario) return telaLogin();
  if (!ehAdmin()) {
    app.innerHTML = `<section class="cartao"><h2>Acesso restrito</h2>
      <p>Esta conta (${esc(usuario.email)}) não é a de administrador. Saia e entre com ${esc(ADMIN_EMAIL)}.</p></section>`;
    return;
  }
  const fn = rotas[nome] || rotas.painel;
  app.innerHTML = `<p class="carregando">Carregando…</p>`;
  try { await fn(param); }
  catch (e) { app.innerHTML = `<section class="cartao"><h2>Algo não carregou</h2><p class="erro">${esc(erroSupabase(e))}</p></section>`; }
}
window.addEventListener("hashchange", rotear);

// ---------- Login ----------
function telaLogin() {
  menu.hidden = true;
  app.innerHTML = `
  <section class="cartao" style="max-width:440px;margin:2rem auto">
    <h2>Entrar</h2>
    <p class="muted">Painel do administrador. Clientes usam o <a href="#/portal">portal por código de acesso</a>, sem login.</p>
    <form id="form-login">
      <div class="campo"><label>E-mail</label><input type="email" name="email" required autocomplete="username" value="${esc(ADMIN_EMAIL)}"></div>
      <div class="campo"><label>Senha</label><input type="password" name="senha" required autocomplete="current-password"></div>
      <p class="erro" id="login-erro" hidden></p>
      <button class="btn" type="submit" style="width:100%">Entrar</button>
    </form>
    <div class="acoes"><button class="btn secundario pequeno" id="btn-recuperar">Esqueci a senha</button></div>
  </section>`;
  document.getElementById("form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const { error } = await sb.auth.signInWithPassword({ email: f.get("email"), password: f.get("senha") });
    if (error) {
      const el = document.getElementById("login-erro");
      el.textContent = "Não foi possível entrar: " + error.message; el.hidden = false; return;
    }
    location.hash = "#/painel"; rotear();
  });
  document.getElementById("btn-recuperar").addEventListener("click", async () => {
    const { error } = await sb.auth.resetPasswordForEmail(ADMIN_EMAIL, { redirectTo: location.href.split("#")[0] });
    toast(error ? "Erro: " + error.message : "Link de recuperação enviado para o seu e-mail.");
  });
}

// ---------- Consultas ----------
async function listar(tabela, ordem = "criado_em", asc = false) {
  const { data, error } = await sb.from(tabela).select("*").order(ordem, { ascending: asc });
  if (error) throw error;
  return data || [];
}
async function salvar(tabela, registro) {
  const q = registro.id
    ? sb.from(tabela).update(registro).eq("id", registro.id)
    : sb.from(tabela).insert(registro);
  const { data, error } = await q.select().single();
  if (error) throw error;
  return data;
}
async function excluir(tabela, id) {
  const { error } = await sb.from(tabela).delete().eq("id", id);
  if (error) throw error;
}

const STATUS_OS = {
  solicitado: "Solicitado", em_execucao: "Em execução", concluido: "Concluído",
  cobrado: "Cobrado", pago: "Pago", cancelado: "Cancelado",
};
const seloStatus = (s) =>
  `<span class="selo ${s === "pago" ? "" : s === "cancelado" ? "cinza" : s === "cobrado" ? "amarelo" : ""}">${STATUS_OS[s] || esc(s)}</span>`;

// ---------- Painel ----------
rota("painel", async () => {
  const [clientes, ordens, transacoes, vencimentos] = await Promise.all([
    listar("gcs_clientes"), listar("gcs_ordens"), listar("gcs_transacoes"), listar("gcs_vencimentos", "vencimento", true),
  ]);
  const aReceber = transacoes.filter((t) => t.tipo === "receber" && !t.pago).reduce((s, t) => s + t.valor_centavos, 0);
  const vencidos = transacoes.filter((t) => !t.pago && t.vencimento && t.vencimento < hojeISO());
  const osAbertas = ordens.filter((o) => !["pago", "cancelado"].includes(o.status));
  const proxVenc = vencimentos.filter((v) => v.status === "pendente").slice(0, 6);
  const nomeCliente = (id) => clientes.find((c) => c.id === id)?.nome || "—";
  app.innerHTML = `
    <div class="grade">
      <section class="cartao"><h3>Clientes ativos</h3><div class="numero-grande">${clientes.filter((c) => c.ativo).length}</div>
        <p><a href="#/clientes">Ver clientes</a> · <a href="#/cliente-novo">Novo cliente</a></p></section>
      <section class="cartao"><h3>Ordens em aberto</h3><div class="numero-grande">${osAbertas.length}</div>
        <p><a href="#/ordens">Ver ordens</a> · <a href="#/ordem-nova">Nova ordem</a></p></section>
      <section class="cartao"><h3>A receber</h3><div class="numero-grande">${brl(aReceber)}</div>
        <p>${vencidos.length ? `<span class="erro">${vencidos.length} vencido(s)</span>` : "Nada vencido"} · <a href="#/financeiro">Meu financeiro</a></p></section>
      <section class="cartao"><h3>Calculadoras</h3><div class="numero-grande">20</div>
        <p>Impostos, RH/folha e salário/preço, conferidas. <a href="#/calculadoras">Abrir</a></p></section>
    </div>
    <section class="cartao"><h2>Próximos vencimentos</h2>
      ${proxVenc.length ? `<div class="tabela-rolavel"><table><tr><th>Vencimento</th><th>Cliente</th><th>Obrigação</th><th>Valor</th></tr>
        ${proxVenc.map((v) => `<tr><td>${dataBR(v.vencimento)}</td><td>${esc(nomeCliente(v.cliente_id))}</td><td>${esc(v.titulo)}</td><td>${v.valor_centavos != null ? brl(v.valor_centavos) : "—"}</td></tr>`).join("")}
        </table></div>` : `<p class="muted">Nenhum vencimento pendente.</p>`}
    </section>`;
});

// ---------- Clientes ----------
rota("clientes", async () => {
  const clientes = await listar("gcs_clientes", "nome", true);
  app.innerHTML = `
    <section class="cartao"><h2>Clientes</h2>
      <div class="busca"><input id="busca-cliente" type="search" placeholder="Buscar por nome, documento ou atividade…"></div>
      <div id="lista-clientes"></div>
      <div class="acoes"><a class="btn" href="#/cliente-novo">Novo cliente</a></div>
    </section>`;
  const desenhar = (filtro = "") => {
    const f = filtro.toLowerCase();
    const lista = clientes.filter((c) => !f || [c.nome, c.documento, c.atividade].join(" ").toLowerCase().includes(f));
    document.getElementById("lista-clientes").innerHTML = lista.length
      ? `<div class="tabela-rolavel"><table><tr><th>Nome</th><th>Tipo</th><th>Atividade</th><th></th></tr>
         ${lista.map((c) => `<tr><td><a href="#/cliente/${c.id}">${esc(c.nome)}</a>${c.ativo ? "" : ' <span class="selo cinza">inativo</span>'}</td>
           <td>${{ mei: "MEI", empresa: "Empresa", pf: "Pessoa física" }[c.tipo] || esc(c.tipo)}</td><td>${esc(c.atividade || "—")}</td>
           <td><a href="#/financeiro-cliente/${c.id}">Financeiro</a></td></tr>`).join("")}</table></div>`
      : `<p class="muted">Nenhum cliente encontrado.</p>`;
  };
  desenhar();
  document.getElementById("busca-cliente").addEventListener("input", (e) => desenhar(e.target.value));
});

function gerarCodigo() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bloco = () => Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  return `${bloco()}-${bloco()}-${bloco().slice(0, 2)}`;
}

async function vencimentosIniciaisMei(clienteId) {
  const hoje = new Date();
  let das = new Date(hoje.getFullYear(), hoje.getMonth(), 20);
  if (das <= hoje) das = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 20);
  let dasn = new Date(hoje.getFullYear(), 4, 31);
  if (dasn <= hoje) dasn = new Date(hoje.getFullYear() + 1, 4, 31);
  const iso = (d) => d.toISOString().slice(0, 10);
  await sb.from("gcs_vencimentos").insert([
    { cliente_id: clienteId, titulo: "DAS mensal do MEI", tipo: "das", vencimento: iso(das), recorrencia: "mensal", status: "pendente", observacoes: "Vence dia 20 do mês seguinte à competência." },
    { cliente_id: clienteId, titulo: "DASN-Simei (declaração anual)", tipo: "dasn", vencimento: iso(dasn), recorrencia: "anual", status: "pendente", observacoes: "Prazo até 31 de maio." },
  ]);
}

function formCliente(c = {}) {
  return `<form id="form-cliente">
    <div class="campo"><label>Nome / razão social *</label><input name="nome" required value="${esc(c.nome || "")}"></div>
    <div class="linha-form">
      <div class="campo"><label>Tipo *</label><select name="tipo">
        ${[["mei", "MEI"], ["empresa", "Empresa (ME/EPP)"], ["pf", "Pessoa física"]].map(([v, l]) =>
          `<option value="${v}" ${c.tipo === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="campo"><label>CPF ou CNPJ</label><input name="documento" inputmode="numeric" value="${esc(c.documento || "")}"></div>
    </div>
    <div class="linha-form">
      <div class="campo"><label>Contato (nome)</label><input name="contato_nome" value="${esc(c.contato_nome || "")}"></div>
      <div class="campo"><label>WhatsApp (com DDD)</label><input name="whatsapp" inputmode="tel" value="${esc(c.whatsapp || "")}"></div>
    </div>
    <div class="linha-form">
      <div class="campo"><label>E-mail</label><input name="email" type="email" value="${esc(c.email || "")}"></div>
      <div class="campo"><label>Atividade</label><input name="atividade" value="${esc(c.atividade || "")}" placeholder="Ex.: comércio varejista"></div>
    </div>
    <div class="linha-form">
      <div class="campo"><label>Regime tributário</label><select name="regime">
        ${["", "MEI", "Simples Nacional", "Lucro Presumido", "Lucro Real", "Pessoa física"].map((r) =>
          `<option ${c.regime === r ? "selected" : ""}>${r}</option>`).join("")}</select></div>
      <div class="campo"><label>Cliente ativo</label><select name="ativo">
        <option value="true" ${c.ativo !== false ? "selected" : ""}>Sim</option>
        <option value="false" ${c.ativo === false ? "selected" : ""}>Não</option></select></div>
    </div>
    <div class="campo"><label>Observações</label><textarea name="observacoes" rows="2">${esc(c.observacoes || "")}</textarea></div>
    <div class="acoes"><button class="btn" type="submit">Salvar cliente</button>
    <a class="btn secundario" href="#/clientes">Voltar</a></div>
  </form>`;
}

rota("cliente-novo", async () => {
  app.innerHTML = `<section class="cartao"><h2>Novo cliente</h2>${formCliente()}</section>`;
  document.getElementById("form-cliente").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.ativo = f.ativo === "true";
    f.codigo_acesso = gerarCodigo();
    try {
      const c = await salvar("gcs_clientes", f);
      if (c.tipo === "mei") await vencimentosIniciaisMei(c.id);
      toast("Cliente cadastrado" + (c.tipo === "mei" ? " com DAS e DASN gerados." : "."));
      location.hash = "#/cliente/" + c.id;
    } catch (err) { toast("Erro: " + erroSupabase(err)); }
  });
});

rota("cliente", async (id) => {
  const { data: c, error } = await sb.from("gcs_clientes").select("*").eq("id", id).single();
  if (error) throw error;
  const [ordens, vencimentos, documentos] = await Promise.all([
    sb.from("gcs_ordens").select("*").eq("cliente_id", id).order("criado_em", { ascending: false }).then((r) => r.data || []),
    sb.from("gcs_vencimentos").select("*").eq("cliente_id", id).order("vencimento").then((r) => r.data || []),
    sb.from("gcs_documentos").select("*").eq("cliente_id", id).order("criado_em", { ascending: false }).then((r) => r.data || []),
  ]);
  app.innerHTML = `
    <section class="cartao"><h2>${esc(c.nome)}</h2>
      <p class="muted">${{ mei: "MEI", empresa: "Empresa", pf: "Pessoa física" }[c.tipo] || esc(c.tipo)}
      ${c.documento ? "· " + esc(c.documento) : ""} ${c.atividade ? "· " + esc(c.atividade) : ""} ${c.regime ? "· " + esc(c.regime) : ""}</p>
      <p>Portal do cliente — código de acesso: <strong>${esc(c.codigo_acesso || "—")}</strong>
      <button class="btn secundario pequeno" id="btn-copiar-codigo">Copiar</button>
      <button class="btn secundario pequeno" id="btn-novo-codigo">Gerar novo (revoga o atual)</button></p>
      <div class="acoes">
        <a class="btn" href="#/ordem-nova/${c.id}">Nova ordem de serviço</a>
        <a class="btn secundario" href="#/financeiro-cliente/${c.id}">Financeiro do cliente</a>
        <button class="btn perigo" id="btn-excluir-cliente">Excluir cliente</button>
      </div>
      <details style="margin-top:1rem"><summary><strong>Editar cadastro</strong></summary>${formCliente(c)}</details>
    </section>
    <section class="cartao"><h3>Ordens de serviço</h3>
      ${ordens.length ? `<div class="tabela-rolavel"><table><tr><th>Serviço</th><th>Valor</th><th>Status</th><th>Vencimento</th></tr>
        ${ordens.map((o) => `<tr><td><a href="#/ordens">${esc(o.titulo)}</a></td><td>${brl(o.valor_centavos)}</td><td>${seloStatus(o.status)}</td><td>${dataBR(o.vencimento)}</td></tr>`).join("")}</table></div>`
        : `<p class="muted">Nenhuma ordem ainda.</p>`}
    </section>
    <section class="cartao"><h3>Vencimentos</h3>
      ${vencimentos.length ? `<div class="tabela-rolavel"><table><tr><th>Data</th><th>Obrigação</th><th>Status</th><th></th></tr>
        ${vencimentos.map((v) => `<tr><td>${dataBR(v.vencimento)}</td><td>${esc(v.titulo)}</td>
          <td>${v.status === "cumprido" ? '<span class="selo">cumprido</span>' : '<span class="selo amarelo">pendente</span>'}</td>
          <td>${v.status === "pendente" ? `<button class="btn secundario pequeno" data-cumprir="${v.id}">Marcar cumprido</button>` : ""}</td></tr>`).join("")}</table></div>`
        : `<p class="muted">Nenhum vencimento.</p>`}
      <form id="form-vencimento" style="margin-top:1rem"><div class="linha-form">
        <div class="campo"><label>Novo vencimento — título</label><input name="titulo" required placeholder="Ex.: Certificado digital"></div>
        <div class="campo"><label>Data</label><input name="vencimento" type="date" required></div></div>
        <div class="linha-form">
        <div class="campo"><label>Recorrência</label><select name="recorrencia"><option value="unico">Único</option><option value="mensal">Mensal</option><option value="anual">Anual</option></select></div>
        <div class="campo"><label>Valor (opcional)</label><input name="valor" inputmode="decimal" placeholder="0,00"></div></div>
        <button class="btn secundario" type="submit">Adicionar vencimento</button></form>
    </section>
    <section class="cartao"><h3>Documentos</h3>
      ${documentos.length ? `<div class="tabela-rolavel"><table><tr><th>Arquivo</th><th>Enviado em</th><th></th></tr>
        ${documentos.map((d) => `<tr><td>${esc(d.nome)}</td><td>${dataBR(d.criado_em)}</td>
          <td><button class="btn secundario pequeno" data-baixar="${esc(d.caminho_storage)}">Baixar</button>
          <button class="btn perigo pequeno" data-excluir-doc="${d.id}" data-caminho="${esc(d.caminho_storage)}">Excluir</button></td></tr>`).join("")}</table></div>`
        : `<p class="muted">Nenhum documento anexado.</p>`}
      <div class="campo" style="margin-top:1rem"><label>Anexar documento (guia, nota, certidão…)</label>
      <input type="file" id="arquivo-doc"></div>
    </section>`;

  document.getElementById("btn-copiar-codigo").onclick = () => {
    navigator.clipboard.writeText(c.codigo_acesso || ""); toast("Código copiado.");
  };
  document.getElementById("btn-novo-codigo").onclick = async () => {
    if (!confirm("Gerar novo código? O código atual deixa de funcionar.")) return;
    await salvar("gcs_clientes", { id: c.id, codigo_acesso: gerarCodigo() });
    toast("Novo código gerado."); rotear();
  };
  document.getElementById("btn-excluir-cliente").onclick = async () => {
    if (!confirm("Excluir este cliente e todos os registros ligados a ele?")) return;
    await excluir("gcs_clientes", c.id); toast("Cliente excluído."); location.hash = "#/clientes";
  };
  document.getElementById("form-cliente").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.ativo = f.ativo === "true"; f.id = c.id;
    await salvar("gcs_clientes", f); toast("Cadastro atualizado."); rotear();
  });
  document.querySelectorAll("[data-cumprir]").forEach((b) => b.onclick = async () => {
    const v = vencimentos.find((x) => x.id === b.dataset.cumprir);
    await salvar("gcs_vencimentos", { id: v.id, status: "cumprido" });
    if (v.recorrencia !== "unico") {
      const d = new Date(v.vencimento + "T12:00:00");
      if (v.recorrencia === "mensal") d.setMonth(d.getMonth() + 1); else d.setFullYear(d.getFullYear() + 1);
      await salvar("gcs_vencimentos", { cliente_id: c.id, titulo: v.titulo, tipo: v.tipo, vencimento: d.toISOString().slice(0, 10), valor_centavos: v.valor_centavos, recorrencia: v.recorrencia, status: "pendente", observacoes: v.observacoes });
    }
    toast("Vencimento cumprido" + (v.recorrencia !== "unico" ? " e próximo gerado." : ".")); rotear();
  });
  document.getElementById("form-vencimento").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    await salvar("gcs_vencimentos", { cliente_id: c.id, titulo: f.titulo, tipo: "personalizado", vencimento: f.vencimento, recorrencia: f.recorrencia, valor_centavos: f.valor ? parseMoeda(f.valor) : null, status: "pendente" });
    toast("Vencimento adicionado."); rotear();
  });
  document.getElementById("arquivo-doc").addEventListener("change", async (e) => {
    const arquivo = e.target.files[0]; if (!arquivo) return;
    const caminho = `${c.id}/${Date.now()}-${arquivo.name.replace(/[^\w.\-]+/g, "_")}`;
    const { error } = await sb.storage.from("gcs-documentos").upload(caminho, arquivo);
    if (error) { toast("Erro no envio: " + error.message); return; }
    await salvar("gcs_documentos", { cliente_id: c.id, nome: arquivo.name, caminho_storage: caminho, tamanho_bytes: arquivo.size });
    toast("Documento anexado."); rotear();
  });
  document.querySelectorAll("[data-baixar]").forEach((b) => b.onclick = async () => {
    const { data, error } = await sb.storage.from("gcs-documentos").createSignedUrl(b.dataset.baixar, 300);
    if (error) { toast("Erro: " + error.message); return; }
    window.open(data.signedUrl, "_blank");
  });
  document.querySelectorAll("[data-excluir-doc]").forEach((b) => b.onclick = async () => {
    if (!confirm("Excluir este documento?")) return;
    await sb.storage.from("gcs-documentos").remove([b.dataset.caminho]);
    await excluir("gcs_documentos", b.dataset.excluirDoc); toast("Documento excluído."); rotear();
  });
});

// ---------- Catálogo ----------
rota("catalogo", async () => {
  const itens = await listar("gcs_catalogo", "categoria", true);
  app.innerHTML = `<section class="cartao"><h2>Catálogo de serviços e produtos</h2>
    <div class="busca"><input id="busca-catalogo" type="search" placeholder="Buscar serviço…"></div>
    <div id="lista-catalogo"></div>
    <details style="margin-top:1rem"><summary><strong>Novo item</strong></summary>
    <form id="form-catalogo">
      <div class="campo"><label>Nome *</label><input name="nome" required></div>
      <div class="linha-form">
        <div class="campo"><label>Categoria</label><input name="categoria" value="Técnico e digital"></div>
        <div class="campo"><label>Tipo</label><select name="tipo"><option value="servico">Serviço</option><option value="produto">Produto</option></select></div>
      </div>
      <div class="linha-form">
        <div class="campo"><label>Preço padrão (R$)</label><input name="preco" inputmode="decimal" placeholder="0,00"></div>
        <div class="campo"><label>Recorrência</label><select name="recorrencia"><option value="unico">Único</option><option value="mensal">Mensal</option><option value="anual">Anual</option></select></div>
      </div>
      <div class="campo"><label>Observações</label><textarea name="observacoes" rows="2"></textarea></div>
      <button class="btn" type="submit">Adicionar ao catálogo</button>
    </form></details></section>`;
  const desenhar = (filtro = "") => {
    const f = filtro.toLowerCase();
    const lista = itens.filter((i) => !f || (i.nome + i.categoria).toLowerCase().includes(f));
    document.getElementById("lista-catalogo").innerHTML =
      `<div class="tabela-rolavel"><table><tr><th>Serviço/produto</th><th>Categoria</th><th>Preço</th><th></th></tr>
      ${lista.map((i) => `<tr><td>${esc(i.nome)}${i.ativo ? "" : ' <span class="selo cinza">inativo</span>'}
        ${i.observacoes ? `<br><small class="muted">${esc(i.observacoes)}</small>` : ""}</td>
        <td>${esc(i.categoria)}</td>
        <td>${i.preco_centavos ? brl(i.preco_centavos) + (i.recorrencia === "mensal" ? "/mês" : i.recorrencia === "anual" ? "/ano" : "") : "a definir"}</td>
        <td><button class="btn secundario pequeno" data-editar="${i.id}">Editar preço</button></td></tr>`).join("")}
      </table></div>`;
    document.querySelectorAll("[data-editar]").forEach((b) => b.onclick = async () => {
      const item = itens.find((x) => x.id === b.dataset.editar);
      const novo = prompt(`Preço de "${item.nome}" (R$):`, (item.preco_centavos / 100).toFixed(2).replace(".", ","));
      if (novo === null) return;
      await salvar("gcs_catalogo", { id: item.id, preco_centavos: parseMoeda(novo) });
      toast("Preço atualizado."); rotear();
    });
  };
  desenhar();
  document.getElementById("busca-catalogo").addEventListener("input", (e) => desenhar(e.target.value));
  document.getElementById("form-catalogo").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    await salvar("gcs_catalogo", { nome: f.nome, categoria: f.categoria, tipo: f.tipo, preco_centavos: parseMoeda(f.preco), recorrencia: f.recorrencia, observacoes: f.observacoes || null, ativo: true });
    toast("Item adicionado."); rotear();
  });
});

// ---------- Ordens de serviço ----------
async function sincronizarFinanceiroOrdem(ordem) {
  const { data: existente } = await sb.from("gcs_transacoes").select("*").eq("ordem_id", ordem.id).maybeSingle();
  if (["cobrado", "pago"].includes(ordem.status)) {
    const registro = {
      cliente_id: ordem.cliente_id, ordem_id: ordem.id, tipo: "receber",
      descricao: ordem.titulo, valor_centavos: ordem.valor_centavos,
      vencimento: ordem.vencimento, pago: ordem.status === "pago",
      pago_em: ordem.status === "pago" ? hojeISO() : null,
    };
    if (existente) await salvar("gcs_transacoes", { id: existente.id, ...registro });
    else await salvar("gcs_transacoes", registro);
  } else if (existente && !existente.pago) {
    await excluir("gcs_transacoes", existente.id);
  }
}

rota("ordens", async () => {
  const [ordens, clientes] = await Promise.all([listar("gcs_ordens"), listar("gcs_clientes", "nome", true)]);
  const nomeCliente = (id) => clientes.find((c) => c.id === id)?.nome || "—";
  app.innerHTML = `<section class="cartao"><h2>Ordens de serviço</h2>
    <div class="acoes" style="margin-bottom:1rem"><a class="btn" href="#/ordem-nova">Nova ordem</a></div>
    ${ordens.length ? `<div class="tabela-rolavel"><table><tr><th>Serviço</th><th>Cliente</th><th>Valor</th><th>Status</th><th>Mudar para</th></tr>
      ${ordens.map((o) => `<tr><td>${esc(o.titulo)}${o.descricao ? `<br><small class="muted">${esc(o.descricao)}</small>` : ""}</td>
        <td><a href="#/cliente/${o.cliente_id}">${esc(nomeCliente(o.cliente_id))}</a></td>
        <td>${brl(o.valor_centavos)}</td><td>${seloStatus(o.status)}</td>
        <td><select data-status="${o.id}">${Object.entries(STATUS_OS).map(([v, l]) =>
          `<option value="${v}" ${o.status === v ? "selected" : ""}>${l}</option>`).join("")}</select></td></tr>`).join("")}
      </table></div>` : `<p class="muted">Nenhuma ordem ainda. Crie a primeira ou gere de uma calculadora.</p>`}
    </section>`;
  document.querySelectorAll("[data-status]").forEach((sel) => sel.onchange = async () => {
    const ordem = ordens.find((o) => o.id === sel.dataset.status);
    const atualizada = await salvar("gcs_ordens", {
      id: ordem.id, status: sel.value,
      pago_em: sel.value === "pago" ? new Date().toISOString() : ordem.pago_em,
      concluido_em: sel.value === "concluido" ? new Date().toISOString() : ordem.concluido_em,
    });
    await sincronizarFinanceiroOrdem(atualizada);
    toast("Status atualizado: " + STATUS_OS[sel.value] + "."); rotear();
  });
});

rota("ordem-nova", async (clienteId) => {
  const [clientes, catalogo] = await Promise.all([listar("gcs_clientes", "nome", true), listar("gcs_catalogo", "nome", true)]);
  const prefill = JSON.parse(sessionStorage.getItem("gcs-os-prefill") || "null");
  sessionStorage.removeItem("gcs-os-prefill");
  app.innerHTML = `<section class="cartao"><h2>Nova ordem de serviço</h2>
    <form id="form-ordem">
      <div class="campo"><label>Cliente *</label><select name="cliente_id" required>
        <option value="">Selecione…</option>
        ${clientes.filter((c) => c.ativo).map((c) => `<option value="${c.id}" ${c.id === clienteId ? "selected" : ""}>${esc(c.nome)}</option>`).join("")}
      </select></div>
      <div class="campo"><label>Serviço do catálogo (preenche título e preço)</label>
        <select id="select-catalogo"><option value="">— avulso / digitar abaixo —</option>
        ${catalogo.filter((i) => i.ativo).map((i) => `<option value="${i.id}" data-preco="${i.preco_centavos}">${esc(i.nome)}${i.preco_centavos ? " — " + brl(i.preco_centavos) : ""}</option>`).join("")}
        </select></div>
      <div class="campo"><label>Título *</label><input name="titulo" required value="${esc(prefill?.titulo || "")}"></div>
      <div class="campo"><label>Descrição</label><textarea name="descricao" rows="2"></textarea></div>
      <div class="linha-form">
        <div class="campo"><label>Valor (R$) *</label><input name="valor" inputmode="decimal" required value="${prefill?.valor != null ? Number(prefill.valor).toFixed(2).replace(".", ",") : ""}"></div>
        <div class="campo"><label>Vencimento</label><input name="vencimento" type="date"></div>
      </div>
      <div class="campo"><label>Status inicial</label><select name="status">
        ${Object.entries(STATUS_OS).filter(([v]) => v !== "cancelado").map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}
      </select></div>
      <div class="acoes"><button class="btn" type="submit">Criar ordem</button><a class="btn secundario" href="#/ordens">Voltar</a></div>
    </form></section>`;
  const selCat = document.getElementById("select-catalogo");
  selCat.onchange = () => {
    const item = catalogo.find((i) => i.id === selCat.value);
    if (!item) return;
    document.querySelector("[name=titulo]").value = item.nome;
    document.querySelector("[name=valor]").value = (item.preco_centavos / 100).toFixed(2).replace(".", ",");
  };
  document.getElementById("form-ordem").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const ordem = await salvar("gcs_ordens", {
      cliente_id: f.cliente_id, catalogo_id: selCat.value || null, titulo: f.titulo,
      descricao: f.descricao || null, valor_centavos: parseMoeda(f.valor),
      vencimento: f.vencimento || null, status: f.status,
    });
    await sincronizarFinanceiroOrdem(ordem);
    toast("Ordem criada."); location.hash = "#/ordens";
  });
});

// ---------- Meu financeiro ----------
rota("financeiro", async () => {
  const [transacoes, clientes] = await Promise.all([listar("gcs_transacoes", "vencimento", true), listar("gcs_clientes", "nome", true)]);
  const nomeCliente = (id) => clientes.find((c) => c.id === id)?.nome || "—";
  const whatsapp = (id) => (clientes.find((c) => c.id === id)?.whatsapp || "").replace(/\D/g, "");
  const receber = transacoes.filter((t) => t.tipo === "receber" && !t.pago).reduce((s, t) => s + t.valor_centavos, 0);
  const pagar = transacoes.filter((t) => t.tipo === "pagar" && !t.pago).reduce((s, t) => s + t.valor_centavos, 0);
  const recebidoMes = transacoes.filter((t) => t.tipo === "receber" && t.pago && (t.pago_em || "").slice(0, 7) === hojeISO().slice(0, 7))
    .reduce((s, t) => s + t.valor_centavos, 0);
  app.innerHTML = `
    <div class="grade">
      <section class="cartao"><h3>A receber</h3><div class="numero-grande">${brl(receber)}</div></section>
      <section class="cartao"><h3>A pagar</h3><div class="numero-grande">${brl(pagar)}</div></section>
      <section class="cartao"><h3>Recebido neste mês</h3><div class="numero-grande">${brl(recebidoMes)}</div></section>
    </div>
    <section class="cartao"><h2>Lançamentos</h2>
      ${transacoes.length ? `<div class="tabela-rolavel"><table><tr><th>Vencimento</th><th>Descrição</th><th>Cliente</th><th>Valor</th><th></th></tr>
        ${transacoes.map((t) => `<tr>
          <td>${dataBR(t.vencimento)}${!t.pago && t.vencimento && t.vencimento < hojeISO() ? ' <span class="selo vermelho">vencido</span>' : ""}</td>
          <td>${t.tipo === "receber" ? "↑" : "↓"} ${esc(t.descricao)} ${t.pago ? '<span class="selo">pago</span>' : ""}</td>
          <td>${esc(nomeCliente(t.cliente_id))}</td><td>${brl(t.valor_centavos)}</td>
          <td style="white-space:nowrap">
            ${!t.pago ? `<button class="btn secundario pequeno" data-baixa="${t.id}">Dar baixa</button>` : `<button class="btn secundario pequeno" data-desfazer="${t.id}">Desfazer baixa</button>`}
            ${t.tipo === "receber" && !t.pago ? `<button class="btn secundario pequeno" data-cobrar="${t.id}">Cobrança WhatsApp</button>` : ""}
          </td></tr>`).join("")}</table></div>`
        : `<p class="muted">Nenhum lançamento. Ordens cobradas entram aqui automaticamente.</p>`}
      <details style="margin-top:1rem"><summary><strong>Novo lançamento manual</strong></summary>
      <form id="form-transacao">
        <div class="linha-form">
          <div class="campo"><label>Tipo</label><select name="tipo"><option value="receber">A receber</option><option value="pagar">A pagar</option></select></div>
          <div class="campo"><label>Cliente (opcional)</label><select name="cliente_id"><option value="">—</option>
            ${clientes.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join("")}</select></div>
        </div>
        <div class="campo"><label>Descrição *</label><input name="descricao" required></div>
        <div class="linha-form">
          <div class="campo"><label>Valor (R$) *</label><input name="valor" inputmode="decimal" required></div>
          <div class="campo"><label>Vencimento</label><input name="vencimento" type="date"></div>
        </div>
        <button class="btn" type="submit">Lançar</button>
      </form></details>
    </section>`;
  const baixar = async (t, pago) => {
    await salvar("gcs_transacoes", { id: t.id, pago, pago_em: pago ? hojeISO() : null });
    if (t.ordem_id) await salvar("gcs_ordens", { id: t.ordem_id, status: pago ? "pago" : "cobrado" });
    toast(pago ? "Baixa registrada." : "Baixa desfeita."); rotear();
  };
  document.querySelectorAll("[data-baixa]").forEach((b) => b.onclick = () => baixar(transacoes.find((t) => t.id === b.dataset.baixa), true));
  document.querySelectorAll("[data-desfazer]").forEach((b) => b.onclick = () => baixar(transacoes.find((t) => t.id === b.dataset.desfazer), false));
  document.querySelectorAll("[data-cobrar]").forEach((b) => b.onclick = () => {
    const t = transacoes.find((x) => x.id === b.dataset.cobrar);
    const texto = `Olá! Passando para lembrar do valor de ${brl(t.valor_centavos)} referente a ${t.descricao}` +
      (t.vencimento ? `, com vencimento em ${dataBR(t.vencimento)}` : "") +
      `. Qualquer dúvida, estou à disposição. Obrigado! — Gilton Vasconcelos, Serviços Digitais e Revenda`;
    navigator.clipboard.writeText(texto);
    const fone = whatsapp(t.cliente_id);
    toast("Cobrança copiada. Cole no WhatsApp do cliente.");
    if (fone) window.open(`https://wa.me/55${fone}?text=${encodeURIComponent(texto)}`, "_blank");
  });
  document.getElementById("form-transacao").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    await salvar("gcs_transacoes", { tipo: f.tipo, cliente_id: f.cliente_id || null, descricao: f.descricao, valor_centavos: parseMoeda(f.valor), vencimento: f.vencimento || null, pago: false });
    toast("Lançamento criado."); rotear();
  });
});

// ---------- Vencimentos ----------
rota("vencimentos", async () => {
  const [vencimentos, clientes] = await Promise.all([listar("gcs_vencimentos", "vencimento", true), listar("gcs_clientes", "nome", true)]);
  const nomeCliente = (id) => clientes.find((c) => c.id === id)?.nome || "—";
  app.innerHTML = `<section class="cartao"><h2>Vencimentos de todos os clientes</h2>
    ${vencimentos.length ? `<div class="tabela-rolavel"><table><tr><th>Data</th><th>Cliente</th><th>Obrigação</th><th>Status</th></tr>
      ${vencimentos.map((v) => `<tr><td>${dataBR(v.vencimento)}${v.status === "pendente" && v.vencimento < hojeISO() ? ' <span class="selo vermelho">vencido</span>' : ""}</td>
        <td><a href="#/cliente/${v.cliente_id}">${esc(nomeCliente(v.cliente_id))}</a></td><td>${esc(v.titulo)}</td>
        <td>${v.status === "cumprido" ? '<span class="selo">cumprido</span>' : '<span class="selo amarelo">pendente</span>'}</td></tr>`).join("")}
      </table></div>` : `<p class="muted">Nenhum vencimento cadastrado.</p>`}
    <p class="muted">Marcar como cumprido e adicionar novos: abra a ficha do cliente.</p></section>`;
});

// ---------- Financeiro do cliente ----------
const CATEGORIAS = {
  entrada: [["vendas", "Vendas de produtos"], ["servicos", "Serviços prestados"], ["outros", "Outras entradas"]],
  saida: [["custos", "Custos"], ["despesas", "Despesas"], ["impostos", "Impostos e taxas"], ["folha", "Folha de pagamento"], ["pro_labore", "Pró-labore / retiradas"], ["outros", "Outras saídas"]],
};
const rotuloCategoria = (tipo, cat) => (CATEGORIAS[tipo] || []).find(([v]) => v === cat)?.[1] || cat;

rota("financeiro-cliente", async (id) => {
  const { data: c, error } = await sb.from("gcs_clientes").select("*").eq("id", id).single();
  if (error) throw error;
  const lancamentos = await sb.from("gcs_lancamentos_cliente").select("*").eq("cliente_id", id)
    .order("data", { ascending: false }).then((r) => { if (r.error) throw r.error; return r.data || []; });
  const ano = new Date().getFullYear();
  const av = avaliarRegime(c, lancamentos);
  const r = av.resumo;
  const mesesNome = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  app.innerHTML = `
    <section class="cartao"><h2>Financeiro do cliente — ${esc(c.nome)}</h2>
      <p class="muted">Entradas e saídas do negócio do cliente, para acompanhar o faturamento e avaliar o regime tributário.
      <a href="#/cliente/${c.id}">Voltar à ficha</a></p>
      <div class="grade">
        <section class="cartao"><h3>Entradas ${ano}</h3><div class="numero-grande">${brl(r.entradas)}</div></section>
        <section class="cartao"><h3>Saídas ${ano}</h3><div class="numero-grande">${brl(r.saidas)}</div></section>
        <section class="cartao"><h3>Resultado ${ano}</h3><div class="numero-grande">${brl(r.resultado)}</div></section>
        <section class="cartao"><h3>Faturamento bruto ${ano}</h3><div class="numero-grande">${brl(r.faturamento)}</div>
          <small class="muted">vendas + serviços</small></section>
      </div>
      ${av.pctLimite != null ? `<p><strong>Limite do MEI:</strong> ${av.pctLimite.toFixed(1).replace(".", ",")}% usado</p>
        <div class="barra"><div class="${av.nivel === "estouro" ? "estouro" : av.nivel === "perto" ? "perto" : ""}"
          style="width:${Math.min(100, av.pctLimite)}%"></div></div>` : ""}
      <h3 style="margin-top:1.2rem">Avaliação de regime</h3>
      <div class="tabela-rolavel"><table>
        ${av.linhas.map((l) => `<tr><td>${esc(l.label)}</td><td><strong>${l.texto ? esc(l.texto) : brl(l.valor)}</strong></td></tr>`).join("")}
      </table></div>
      <p class="${av.nivel === "estouro" ? "erro" : av.nivel === "perto" ? "alerta-txt" : ""}"><strong>Recomendação:</strong> ${esc(av.recomendacao)}</p>
    </section>
    <section class="cartao"><h3>Mês a mês (${ano})</h3>
      <div class="tabela-rolavel"><table><tr><th>Mês</th><th>Entradas</th><th>Saídas</th><th>Resultado</th><th>Faturamento</th></tr>
      ${r.meses.map((m) => `<tr><td>${mesesNome[m.mes - 1]}</td><td>${brl(m.entradas)}</td><td>${brl(m.saidas)}</td><td>${brl(m.resultado)}</td><td>${brl(m.faturamento)}</td></tr>`).join("")}
      </table></div>
    </section>
    <section class="cartao"><h3>Lançamentos</h3>
      <form id="form-lancamento">
        <div class="linha-form">
          <div class="campo"><label>Data *</label><input name="data" type="date" required value="${hojeISO()}"></div>
          <div class="campo"><label>Tipo *</label><select name="tipo" id="lanc-tipo">
            <option value="entrada">Entrada</option><option value="saida">Saída</option></select></div>
        </div>
        <div class="linha-form">
          <div class="campo"><label>Categoria *</label><select name="categoria" id="lanc-categoria"></select></div>
          <div class="campo"><label>Valor (R$) *</label><input name="valor" inputmode="decimal" required placeholder="0,00"></div>
        </div>
        <div class="campo"><label>Descrição</label><input name="descricao" placeholder="Ex.: vendas da semana, aluguel, DAS…"></div>
        <button class="btn" type="submit">Lançar</button>
      </form>
      ${lancamentos.length ? `<div class="tabela-rolavel" style="margin-top:1rem"><table><tr><th>Data</th><th>Tipo</th><th>Categoria</th><th>Descrição</th><th>Valor</th><th></th></tr>
        ${lancamentos.slice(0, 80).map((l) => `<tr><td>${dataBR(l.data)}</td>
          <td>${l.tipo === "entrada" ? "↑ entrada" : "↓ saída"}</td><td>${esc(rotuloCategoria(l.tipo, l.categoria))}</td>
          <td>${esc(l.descricao || "—")}</td><td>${brl(l.valor_centavos)}</td>
          <td><button class="btn perigo pequeno" data-excluir-lanc="${l.id}">Excluir</button></td></tr>`).join("")}
        </table></div>` : `<p class="muted">Nenhum lançamento ainda. Comece pelas entradas de vendas/serviços do mês.</p>`}
    </section>`;
  const selTipo = document.getElementById("lanc-tipo");
  const selCat = document.getElementById("lanc-categoria");
  const preencherCategorias = () => {
    selCat.innerHTML = CATEGORIAS[selTipo.value].map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  };
  selTipo.onchange = preencherCategorias; preencherCategorias();
  document.getElementById("form-lancamento").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    await salvar("gcs_lancamentos_cliente", {
      cliente_id: c.id, data: f.data, tipo: f.tipo, categoria: f.categoria,
      descricao: f.descricao || null, valor_centavos: parseMoeda(f.valor),
    });
    toast("Lançamento registrado."); rotear();
  });
  document.querySelectorAll("[data-excluir-lanc]").forEach((b) => b.onclick = async () => {
    if (!confirm("Excluir este lançamento?")) return;
    await excluir("gcs_lancamentos_cliente", b.dataset.excluirLanc); rotear();
  });
});

// ---------- Calculadoras ----------
rota("calculadoras", async () => {
  app.innerHTML = `<section class="cartao"><h2>Calculadoras</h2>
    <p class="muted">Caixa de ferramentas do atendimento, parâmetros de 2026 e fonte oficial em cada cálculo.
    Qualquer resultado vira ordem de serviço com um toque. Funcionam sem conexão.</p>
    <div id="area-calculadoras"></div></section>`;
  renderCalculadoras(document.getElementById("area-calculadoras"), {
    aoVirarOS: ({ titulo, valor }) => {
      sessionStorage.setItem("gcs-os-prefill", JSON.stringify({ titulo, valor }));
      location.hash = "#/ordem-nova";
    },
  });
});

// ---------- Portal do cliente (sem login, por código) ----------
async function telaPortal(codigoParam) {
  menu.hidden = true;
  document.getElementById("btn-sair").hidden = true;
  app.innerHTML = `<section class="cartao" style="max-width:520px;margin:2rem auto">
    <h2>Área do cliente</h2>
    <p class="muted">Digite o código de acesso que você recebeu para ver seus serviços, valores, vencimentos e documentos.</p>
    <form id="form-portal">
      <div class="campo"><label>Código de acesso</label>
      <input name="codigo" required autocomplete="off" style="text-transform:uppercase" placeholder="XXXX-XXXX-XX"
        value="${esc(codigoParam || "")}"></div>
      <p class="erro" id="portal-erro" hidden></p>
      <button class="btn" type="submit" style="width:100%">Entrar</button>
    </form>
    <div id="portal-conteudo"></div>
  </section>`;
  const entrar = async (codigo) => {
    const { data, error } = await sb.rpc("gcs_portal", { p_codigo: codigo });
    const erroEl = document.getElementById("portal-erro");
    if (error || !data) {
      erroEl.textContent = error ? "Não foi possível consultar agora. Tente de novo em instantes."
        : "Código não encontrado. Confira o código e tente de novo.";
      erroEl.hidden = false; return;
    }
    erroEl.hidden = true;
    const ordens = data.ordens || [], vencimentos = data.vencimentos || [], documentos = data.documentos || [];
    document.getElementById("portal-conteudo").innerHTML = `
      <h3 style="margin-top:1.4rem">Olá, ${esc(data.cliente?.nome || "")}</h3>
      <h4>Seus serviços</h4>
      ${ordens.length ? `<div class="tabela-rolavel"><table><tr><th>Serviço</th><th>Valor</th><th>Status</th></tr>
        ${ordens.map((o) => `<tr><td>${esc(o.titulo)}</td><td>${brl(o.valor_centavos)}</td><td>${seloStatus(o.status)}</td></tr>`).join("")}</table></div>`
        : `<p class="muted">Nenhum serviço registrado ainda.</p>`}
      <h4>Vencimentos</h4>
      ${vencimentos.length ? `<div class="tabela-rolavel"><table><tr><th>Data</th><th>Obrigação</th><th>Status</th></tr>
        ${vencimentos.map((v) => `<tr><td>${dataBR(v.vencimento)}</td><td>${esc(v.titulo)}</td>
          <td>${v.status === "cumprido" ? '<span class="selo">cumprido</span>' : '<span class="selo amarelo">pendente</span>'}</td></tr>`).join("")}</table></div>`
        : `<p class="muted">Nenhum vencimento.</p>`}
      <h4>Documentos</h4>
      ${documentos.length ? `<ul>${documentos.map((d) => `<li>${esc(d.nome)} <small class="muted">(${dataBR(d.criado_em)})</small>
        <button class="btn secundario pequeno" data-solicitar-doc="${esc(d.nome)}">Solicitar envio</button></li>`).join("")}</ul>
        <p class="muted">Por segurança, o arquivo é enviado por Gilton após a solicitação.</p>`
        : `<p class="muted">Nenhum documento ainda.</p>`}
      <h4>Solicitar um serviço</h4>
      <form id="form-solicitar">
        <div class="campo"><label>O que você precisa? *</label><input name="titulo" required maxlength="160" placeholder="Ex.: emitir nota fiscal, DAS do mês…"></div>
        <div class="campo"><label>Detalhes</label><textarea name="descricao" rows="2"></textarea></div>
        <button class="btn" type="submit">Enviar solicitação</button>
      </form>`;
    document.getElementById("form-solicitar").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const { data: ok, error: err } = await sb.rpc("gcs_portal_solicitar",
        { p_codigo: codigo, p_titulo: f.titulo, p_descricao: f.descricao || null });
      if (err || !ok) { toast("Não foi possível enviar. Tente de novo."); return; }
      toast("Solicitação enviada! Gilton já recebeu no painel.");
      entrar(codigo);
    });
    document.querySelectorAll("[data-solicitar-doc]").forEach((b) => b.onclick = async () => {
      const { data: ok } = await sb.rpc("gcs_portal_solicitar",
        { p_codigo: codigo, p_titulo: "Enviar documento: " + b.dataset.solicitarDoc, p_descricao: "Solicitado pelo portal do cliente." });
      toast(ok ? "Pedido de envio registrado." : "Não foi possível registrar.");
    });
  };
  document.getElementById("form-portal").addEventListener("submit", (e) => {
    e.preventDefault();
    entrar(new FormData(e.target).get("codigo").trim().toUpperCase());
  });
  if (codigoParam) entrar(codigoParam.toUpperCase());
}

rotear();
