# Gestão de Clientes e Serviços

Site/PWA próprio de Gilton Vasconcelos (Serviços Digitais e Revenda, Triunfo/PE)
para gerir clientes MEI, empresas e pessoa física: cadastro, catálogo de
serviços com preços, ordens de serviço, financeiro, financeiro do cliente com
avaliação de regime tributário, vencimentos, documentos, portal do cliente por
código de acesso e 20 calculadoras (impostos, RH/folha, salário/preço).

- **Front-end:** site estático sem build (HTML/CSS/JS), publicado no GitHub Pages.
- **Banco e login:** Supabase (projeto `plataforma-cursos`, tabelas `gcs_*` com RLS;
  portal do cliente por função RPC que valida o código — sem leitura pública).
- **PWA:** instalável, abertura offline do shell e calculadoras offline;
  dados de clientes exigem conexão.

Instalação e publicação: veja [docs/SETUP.md](docs/SETUP.md).
Testes das calculadoras: `node testes-calculadoras.mjs`.
