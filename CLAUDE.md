# CLAUDE.md, Thunder

Leitor Desktop (Tauri 2 + React + TypeScript, Bun) de documentação de engenharia em Markdown.
Português brasileiro, nunca travessão. Visão geral e comandos no `README.md`.

## Regras

1. **Só leitura.** O Thunder não escreve na pasta lida nem no backlog, e não roda git. A fonte dos
   docs é a pasta de File > Open Folder; cada janela guarda a sua.
2. **Nada inferido vira dado.** O confronto é por id escrito no arquivo ou no item. O que for
   aproximação (equivalência de nome de módulo) aparece rotulado como aproximação na tela.
3. **O token do backlog fica na casca.** Nenhum comando devolve o token para a interface.
4. **O formato dos docs é contrato do projeto lido, não daqui.** Mudou o modelo de PDR, ADR ou RFC
   lá, muda o parser aqui (`src/lib/model.ts`) e o teste acusa.
5. **Dois lugares para um comando:** `src-tauri/src/lib.rs` e a ponte em `vite.config.ts`. Mudar os
   dois na mesma entrega.
6. **Repositório público.** Nenhum caminho de máquina, nome de projeto, de empresa ou de módulo real
   entra no código, no teste nem na documentação. O que é do ambiente vem por configuração ou por
   variável de ambiente.

## Antes de entregar

```bash
bunx tsc --noEmit
THUNDER_REPO=<repo> bun test
cd src-tauri && THUNDER_FOLDER=<pasta> cargo test --lib -- --ignored --nocapture
```

## Design

Paleta de tempestade em `src/styles.css`. O amarelo (`--bolt`) é só da citação clicável e do item
ativo. Literata no texto dos documentos, Instrument Sans na interface, as duas embutidas.
