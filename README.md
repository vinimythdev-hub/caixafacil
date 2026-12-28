# CaixaFácil

![CaixaFácil: Visão Geral Desktop e Android PWA](linkedin-kit/caixafacil-capa-linkedin.png)

Um caderno de papel funciona bem para cobrar 10 pessoas na rua. O problema começa quando a carteira passa de 40 nomes, alguém abate parte do saldo e as anotações ficam rasuradas ou se perdem.

O **CaixaFácil** é uma aplicação web e PWA instalável (Desktop e Android) desenvolvida em **React 19, TypeScript, Node.js e PostgreSQL** para substituir cadernetas manuais de controle financeiro e cobranças diárias, preservando a leitura direta por dia de vencimento (`01` a `31`) com precisão contábil, segurança multiusuário e uso fluido offline na rua.

## O que o sistema resolve na prática

- **Agenda Mensal (`01` a `31`) e Modo Discreto:** ordenação automática por dia de vencimento com status calculado (`Pago`, `Vence Hoje`, `Atrasado`, `A Vencer`), baixa de pagamento em 1 clique e botão para ocultar valores em locais públicos.
- **Juros Mensais e Dívida Fixa Sem Juros:** suporte a aportes, abatimentos, encargos opcionais por atraso (multa fixa e juro diário), quitação integral e **renegociação de contrato em 1 clique** mantendo vínculo histórico entre o acordo encerrado e o novo.
- **Financeiro, Metas e Sócios:** fluxo de caixa cronológico sem dupla contagem em renegociações, acompanhamento de **Previsto vs. Realizado**, meta mensal configurável, divisão exata de lucros entre sócios/investidores em centavos inteiros e exportação `.csv` com proteção contra formula injection.
- **Portal do Cliente, PIX BR Code e WhatsApp:** página isolada por token HMAC e verificação dos 4 últimos dígitos do telefone, geração de **QR Code e PIX Copia e Cola** no padrão EMV do Banco Central, comprovante público por link direto no WhatsApp e trava anti-duplicidade pelo ID E2E da transação PIX.
- **Impressão A4 Dedicada (`@media print`):** presets rápidos, ordenação por urgência, prévia mobile e geração de folha pautada para campo ou agenda preenchida do mês.
- **Termos Jurídicos A4, CPF Opcional e Cofre de Documentos:** aba dedicada **Termos & Docs** para emitir Termo de Empréstimo e Confissão de Dívida (A4, valor por extenso, código rastreável e hash SHA-256), validação matemática opcional de CPF e guarda segura de documentos assinados, RG/CNH e comprovantes com validação de magic bytes anti-XSS no servidor.
- **Multiusuário, Cadernetas e Auditoria no Servidor:** múltiplas cadernetas isoladas por usuário, permissões granulares por perfil, bloqueio opcional por PIN de 4 dígitos (com desbloqueio automático no 4º dígito), backup completo `v2` e log de auditoria operacional.

## Decisões de Engenharia

1. **Fila offline que não sobrescreve outros operadores:** quando o celular fica sem sinal 4G, o PWA não envia um JSON antigo inteiro ao reconectar. Ele enfileira ações com IDs idempotentes no armazenamento local; assim que a rede volta, busca a revisão mais recente no servidor, reaplica cada pagamento em cima dela e valida a concorrência com `expectedRevision` (`HTTP 409`).
2. **Auditoria operacional calculada exclusivamente no servidor:** o navegador nunca envia eventos prontos de log. Em cada `PUT /api/state`, o servidor compara o estado anterior com o novo em [operationalAudit.mjs](shared/operationalAudit.mjs) e registra quem recebeu, estornou, quitou, renegociou ou lançou no caixa.
3. **Divisão de lucros em centavos exatos e BR Code EMV nativo:** os cálculos financeiros usam inteiros de centavos e o método de maior resto (Hamilton) para nunca sobrar ou faltar `R$ 0,01` entre sócios, além de montar e assinar payloads PIX (`CRC16-CCITT`) diretamente em [pixBrCode.mjs](shared/pixBrCode.mjs).
4. **Carregamento sob demanda e backend modular:** o frontend divide visões e gavetas secundárias com `React.lazy` (`AdminHubView`, `FinanceiroView`, `PrintCenterView`, `TermosDocsView`, `ClientesView`, `QuitadosView` e modais/gavetas), enquanto o backend separa rotas públicas, autenticação, admin, documentos e cadernetas com cache em memória no armazenamento JSON local ([localStore.js](server/localStore.js)).

## Arquitetura do Projeto

```text
├── server.js                  # Entrypoint HTTP nativo e arquivos estáticos (app-dist)
├── server/
│   ├── auth.js                # Sessões HMAC (HttpOnly), PIN, scrypt e RateLimiter
│   ├── db.js                  # Camada PostgreSQL (pg) com fallback automático para local-file
│   ├── documentUtils.js       # Validação de magic bytes anti-XSS, SHA-256 e armazenamento de anexos
│   ├── localStore.js          # Cache em memória (mtime/size) e gravação atômica local
│   ├── httpUtils.js           # Guardas de sessão/PIN, headers CSP/segurança e parsers JSON/form
│   ├── portalHtml.js          # Renderização server-side do Portal do Cliente e QR Code PIX
│   ├── receiptHtml.js         # Renderização pública de comprovantes (/r/:code)
│   └── routes/                # publicRoutes, authRoutes, adminRoutes e workspaceRoutes
├── shared/
│   ├── cpf.mjs                # Validação matemática, formatação e máscara LGPD de CPF
│   ├── format.mjs             # Formatadores BRL, datas BR/ISO e escape HTML/JSON compartilhados
│   ├── permissions.mjs        # Matriz de papéis, permissões e validação server-side de mutações
│   ├── operationalAudit.mjs   # Extração de eventos de auditoria a partir do diff de caderneta
│   ├── ledgerSummary.mjs      # Resumo mensal consolidado entre cadernetas no painel admin
│   ├── pixBrCode.mjs          # Gerador de BR Code EMV / CRC16-CCITT
│   ├── validateData.mjs       # Validação de schema da caderneta e backup completo v2
│   └── valorExtenso.mjs       # Conversão de valores em reais para extenso (termos A4)
└── src/
    ├── App.tsx                # Shell operacional, navegação PWA, sincronização offline e lazy loading
    ├── components/            # AgendaView, FinanceiroView, TermosDocsView, PrintCenterView, AdminHubView, LoanTermModal e drawer/
    └── domain/finance/        # Regras financeiras divididas em dates, loans, cashflow e partners
```

## Stack e Qualidade

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, Lucide Icons
- **Backend:** Node.js HTTP nativo, sessões HMAC assinadas, `scrypt` assíncrono para senhas e PIN
- **Banco de Dados:** PostgreSQL (`pg`) com migração e fallback automático para arquivo local JSON (`DATA_DIR`)
- **Testes:** `46` testes automatizados em `8` suítes no Vitest (`finance`, `offlineQueue`, `pixBrCode`, `receipt`, `storage`, `adminHelpers`, `cpfAndExtenso` e `server`) e verificação em navegador headless (desktop e mobile)

## Como Rodar Localmente

```bash
npm install
npm run build
npm test
npm run start
```

Ao iniciar o servidor (`http://localhost:8080`), se ainda não houver usuários cadastrados, o console exibirá o **Código de Primeiro Acesso** para criar a conta administrativa pela tela inicial.

> **Banco de dados:** defina `DATABASE_URL` no ambiente para persistência em PostgreSQL (`npm run start`). Sem `DATABASE_URL`, o sistema opera em modo local salvando em `DATA_DIR` (padrão `./data`). Para definir o administrador inicial automaticamente via ambiente, utilize `ADMIN_USER`, `ADMIN_PASSWORD` e `APP_SECRET`.
