# Thunder

Leitor Desktop de documentação de engenharia em Markdown: mapa C4, PDR, ADR, RFC, mandamentos e
planos de branch de um projeto, confrontados com os itens de um backlog. Só leitura.

## O que mostra

| Tela | O que tem |
|---|---|
| Mapa | Contexto (quem está fora), módulos com as conexões da coluna "Conectado a", e dentro de cada módulo os componentes com as regras que os declaram |
| Regras de produto (PDR) | Todas as regras, com filtro por módulo, status e texto; cada regra com as ADR que a atendem, as RFC, os planos e os itens do backlog que a citam |
| Decisões técnicas (ADR) | A decisão, o que ela declara em `Atende:`, de quais ADR depende e quem a cita |
| Propostas (RFC) | A RFC por seção, com o PRD (item do backlog do cabeçalho) ao lado, o plano da branch, e as regras citadas na RFC, no PRD ou nos dois |
| Mandamentos | Os princípios e quem cita cada um |
| Planos de branch | `docs/tasks/<branch>.md` com o andamento do checklist, o backlog, a RFC e as regras que consome |

Todo id citado no texto (`PDR12`, `ADR 0003`, `RFC 0002`, `Mandamento 1`, `M-10`) vira link, com
prévia ao passar o mouse. Id que não existe na pasta aberta aparece pontilhado. `⌘K` busca por id ou
palavra.

## Os documentos que ele espera

Dentro de `docs/`:

| Arquivo | Formato |
|---|---|
| `map.md` | Seção de contexto com tabela (quem, papel) e seção de módulos com tabela: módulo, status, responsabilidade, componentes separados por `;`, link para o arquivo de regras, conectado a |
| `<modulo>/pdr.md` | Um bloco por regra: `### PDRnn · título`, com linhas `- componente:`, `- status:`, `- regra:`, `- depende de:`, `- fonte:` |
| `adr/NNNN-slug.md` | `# ADR NNNN · título`, com linhas `- Atende: PDRnn` |
| `rfc/NNNN-slug.md` | Cabeçalho YAML com `status:` e `backlog: <id>`, e seções `##` |
| `commandments.md` | Um parágrafo por princípio, começando em `**Mandamento N: ...**` |
| `tasks/<branch>.md` | `# <branch> · título`, linhas `- Backlog:` e `- RFC:`, e checklist `- [ ]` |

## De onde lê

- **Docs:** a pasta aberta em **File > Open Folder** (⌘O). Pode ser a raiz do projeto, e o Thunder lê
  a pasta `docs/` dentro dela, ou a própria pasta de docs. Lê os arquivos como estão no disco,
  inclusive o que ainda não foi commitado. **File > Reload** (⌘R), ou o botão Reler, lê de novo.
- **Mais de uma janela:** **File > New Window** (⌘N). Cada janela guarda a própria pasta, e o título
  mostra qual é. Serve para ler duas branches lado a lado, cada uma no seu worktree. A janela
  principal lembra a pasta entre aberturas do app; as outras começam vazias.
- **Backlog (opcional):** uma API HTTP com `GET /api/work-items` e `GET /api/tickets`. Em
  Configurações, aponte um arquivo `.env` com `BACKLOG_API_URL` e `BACKLOG_API_TOKEN`. O token fica
  na casca Rust e não chega à interface. Sem isso, o Thunder funciona só com os docs.

O Thunder não roda git e não escreve em nada.

## Usar

```bash
bun install
bun run app          # abre o app em modo de desenvolvimento (Tauri)
bun run empacotar    # gera src-tauri/target/release/bundle/macos/Thunder.app
THUNDER_FOLDER=<pasta> bun run dev          # só a interface, no navegador, em http://127.0.0.1:1420
THUNDER_REPO=<repo git> bun test            # parser contra os docs reais de um repositório
cd src-tauri && THUNDER_FOLDER=<pasta> cargo test --lib -- --ignored --nocapture
```

## Como é feito

- `src-tauri/src/lib.rs`: a casca. Comandos de configuração, docs e backlog, e o menu File.
- `vite.config.ts`: a ponte de desenvolvimento, com os mesmos comandos em TypeScript, só para abrir
  a interface no navegador. Mudou um comando no Rust, muda aqui.
- `src/lib/model.ts`: o parser. Transforma os `.md` no modelo e monta o índice de citações nos dois
  sentidos. Determinístico: só o que está escrito, casado pelo id.
- `src/views/`: as telas. `src/components/Md.tsx` renderiza o markdown e transforma id em link.

## Limites conhecidos

- O nome do módulo no backlog pode não ser o nome do módulo no mapa. A lista "Backlog aberto pelo
  nome do módulo" usa uma tabela de equivalência editável nas configurações e é aproximação; a lista
  "Backlog que cita uma regra daqui" é casada pelo id.
- Uma pasta por janela.
- O app não é assinado nem notarizado.
