# BookByBook — Fase 0: análise, viabilidade e arquitetura

> Data da análise: 7 de dezembro de 2026. Versões de bibliotecas conferidas no registro npm nessa data.
> Tudo o que aparece como **"validado"** foi executado de verdade neste ambiente (Linux, Google Chrome headless).
> Nada foi testado em iPhone, Galaxy Tab ou no Acer. Esses itens estão marcados como **"pendente em dispositivo físico"**.

---

## 1. Avaliação crítica da proposta

**Pontos fortes**

- O problema é real e bem delimitado: arquivos próprios, vários dispositivos, sem assinatura. Isso dá ao projeto uma história clara para entrevistas.
- Os princípios (offline-first, local-first, privacidade, custo zero) são coerentes entre si e com a escolha de PWA.
- A separação entre identidade lógica do livro e identidade física do arquivo, e a exigência de não resolver conflitos pela "maior posição", mostram maturidade de modelagem. São exatamente os pontos que um entrevistador sênior vai explorar.
- O desenvolvimento por fases com validação de riscos primeiro é a ordem certa.

**Pontos de atenção (e o que recomendo)**

| # | Ponto | Por que importa | Recomendação |
|---|---|---|---|
| 1 | Escopo da v1.0 é muito grande (≈ 9 áreas funcionais, 10 telas, sync, estatísticas, i18n, design system). | Para uma pessoa estudando, isso é facilmente 6 a 12 meses. Risco de nunca chegar a uma versão usável. | Definir um **MVP usável diariamente** (Fase 2) e lançar `v0.x` públicas cedo. A v1.0 vira um marco, não o primeiro release. |
| 2 | **Supabase Free pausa o projeto após ~7 dias de baixa atividade** ([docs](https://supabase.com/docs/guides/platform/free-project-pausing)). | Se você ficar uma semana sem ouvir, a sincronização para até você reativar o projeto no painel. | Sync é **opcional e tolerante a falhas**: o app nunca depende dele. Documentar a limitação; oferecer exportação/importação de backup em JSON como "sync manual"; manter o `SyncEngine` atrás de uma interface para trocar de backend. |
| 3 | "Controle de volume quando permitido". | No iOS, `HTMLMediaElement.volume` não é controlável por JavaScript (o volume é sempre o do hardware). | Esconder o controle de volume no iOS por detecção de capacidade, não por user-agent. |
| 4 | "Web Audio API quando necessário". | Rotear o `<audio>` pelo Web Audio (`createMediaElementSource`) é uma fonte conhecida de problemas de reprodução em segundo plano no iOS, e `decodeAudioData` decodifica o livro inteiro em RAM. | Não usar Web Audio na v1. Velocidade + preservação de tom já vêm do `HTMLMediaElement` (`playbackRate`, `preservesPitch`). |
| 5 | Capítulos de M4B. | Navegadores não expõem a lista de capítulos de um MP4. | Ler os capítulos com um parser leve no próprio app (Fase 3), escolhido depois de comparar tamanho do bundle. Para MP3 multi-arquivo, cada arquivo é um capítulo. |
| 6 | SHA-256 de arquivos grandes. | `crypto.subtle.digest()` não é incremental: exige o arquivo inteiro em memória. | PoC usa uma impressão digital rápida (tamanho + 1 MiB inicial + 1 MiB final). Na Fase 4, SHA-256 completo em streaming dentro de um Web Worker, com uma biblioteca WASM incremental. |
| 7 | Estrutura de pastas proposta tem camadas genéricas (`services/`, `hooks/`, `utils/`, `types/`, `stores/`). | Pastas genéricas viram "gaveta de bagunça" e escondem o acoplamento. | Hooks, stores e tipos ficam **dentro da feature** que os usa. Ver seção 12. |
| 8 | Estatísticas "sem contar duas vezes". | Se cada dispositivo somar minutos em um contador, o sync duplica. | Estatística é **derivada de sessões de escuta imutáveis** com UUID gerado no dispositivo. Upsert idempotente ⇒ sem dupla contagem. |
| 9 | Netlify. | Funciona, mas não é necessário. | GitHub Pages ou Cloudflare Pages também servem. O que importa: HTTPS (obrigatório para Service Worker) e poder configurar cabeçalhos (CSP `frame-ancestors`). |

---

## 2. Viabilidade técnica nos seus três dispositivos

| Capacidade | iPhone 11 (Safari iOS 26) | Galaxy Tab S8+ (Chrome Android) | Acer Nitro V15 (Chrome/Edge Windows) |
|---|---|---|---|
| Instalar como app | Sim, "Adicionar à Tela de Início" (sem prompt automático) | Sim (WebAPK, prompt de instalação) | Sim (Chrome/Edge) |
| Abrir offline (Service Worker) | Sim | Sim | Sim |
| MP3 | Sim | Sim | Sim |
| M4A/M4B (AAC) | Sim | Sim | Sim |
| OPFS com `createWritable()` | **Sim a partir do iOS 26.0** ([caniuse](https://caniuse.com/mdn-api_filesystemfilehandle_createwritable)) | Sim | Sim (Chromium 86+) |
| IndexedDB com Blob (fallback) | Sim | Sim | Sim |
| `navigator.storage.persist()` | Heurístico: favorece app na Tela de Início ([WebKit](https://webkit.org/?p=14403)) | Heurístico: favorece app instalado | Heurístico |
| Cota de armazenamento | Até ~60% do disco por origem (Safari 17+; mesma regra para app na Tela de Início) | Até 60% do disco por origem (Chrome) | Idem |
| Áudio em segundo plano / tela bloqueada | Sim desde iOS 15.4 ([WebKit bug 198277](https://bugs.webkit.org/show_bug.cgi?id=198277)), **com problemas conhecidos** (ver seção 3) | Sim, com notificação de mídia | Sim |
| Media Session (controles do SO, fone Bluetooth) | Sim, com limitações | Sim | Sim |
| `preservesPitch` | Sim ([MDN](https://developer.mozilla.org/docs/Web/API/HTMLMediaElement/preservesPitch)) | Sim | Sim |
| Controle de volume via JS | **Não** | Sim | Sim |

**iPhone 11 e iOS 26:** a Apple confirmou que o iOS 26 suporta iPhone 11 e posteriores ([MacRumors](https://www.macrumors.com/2025/06/09/ios-26-supports-iphone-11-and-newer/)). Se o seu iPhone estiver no iOS 26, o caminho OPFS funciona. Se estiver em iOS 17 ou 18, o app cai automaticamente para IndexedDB (já implementado na PoC).

**Conclusão:** viável nos três. O Android e o Windows são "cidadãos de primeira classe". O iPhone é viável, mas é o dispositivo de **maior risco** e precisa de teste físico cedo (Fase 0, itens pendentes abaixo).

**Bônus para o Windows (futuro):** Chrome/Edge suportam `showDirectoryPicker()`, o que permitiria apontar para uma pasta de audiobooks **sem copiar** os arquivos. Não existe no iOS, então fica como melhoria opcional do desktop.

---

## 3. Principais limitações da PWA (foco no iOS)

1. **Armazenamento separado entre Safari e app instalado.** No iOS, o app adicionado à Tela de Início tem seu próprio armazenamento. Se você importar livros numa aba do Safari, eles **não aparecem** no app instalado. A UI deve orientar a instalar primeiro e importar depois.
2. **Limpeza por inatividade.** No Safari (aba), dados escritos por script podem ser apagados após 7 dias sem uso. Apps na Tela de Início têm contador próprio, zerado ao usar o app, e a WebKit declara que não espera apagar dados deles ([WebKit](https://webkit.org/?p=10218)). Mesmo assim: **não presumir armazenamento permanente.** O app mostra o status de `persisted()` e explica o risco.
3. **Controles da tela de bloqueio após pausa longa.** Há relatos de que, numa PWA no iOS, depois de ~30 s pausado, o botão play da tela de bloqueio para de responder até o app voltar ao primeiro plano ([Apple Developer Forums](https://developer.apple.com/forums/thread/762582)). Isso afeta o caso de uso "pausei, guardei o celular, voltei 10 minutos depois". **Precisa ser testado no seu iPhone.** Mitigação: documentar; ao voltar ao app, retomar exatamente do ponto salvo.
4. **O SO pode encerrar o app em segundo plano sem disparar `pagehide`.** Por isso o progresso é salvo **a cada 5 s durante a reprodução** (não só no pause/fechamento). Perda máxima ≈ 5 s.
5. **Sem prompt de instalação automático** no iOS: é preciso um guia na UI ("Compartilhar → Adicionar à Tela de Início").
6. **Sem Background Sync / Periodic Background Sync** no Safari: a sincronização acontece quando o app está aberto (ao abrir, ao voltar ao primeiro plano, ao reconectar).
7. **Volume** não controlável via JS; **Screen Wake Lock** não é necessário para áudio.
8. **Importação de arquivos** no iOS passa pelo app Arquivos (seletor de documentos). Não há acesso a pastas.
9. **Interrupções** (ligação, Siri, outro app de áudio): o navegador pausa o `<audio>` e dispara `pause`. O app salva o progresso nesse evento; retomada automática após a ligação **não** é garantida no iOS.

---

## 4. Arquitetura recomendada

**Estilo:** *Ports and Adapters* (hexagonal) leve + organização por features.

- **Domínio** (`src/domain`): tipos, regras puras (progresso, retomada, conclusão, detecção de formato) e **interfaces (ports)**: `FileStore`, `LibraryRepository`, `PlaybackRepository`, `AudioEngine`, `Clock`. Futuramente `SyncEngine` e `AuthenticationProvider`. Não importa React, Dexie, OPFS nem Supabase.
- **Aplicação** (`src/application`): casos de uso que orquestram as portas (`importAudioFile`, `ProgressTracker`; depois `syncNow`, `migrateGuestToAccount`).
- **Infraestrutura** (`src/infrastructure`): adaptadores concretos (Dexie, OPFS, IndexedDB-Blob, `HTMLAudioElement`, Media Session; depois Supabase).
- **Features + UI** (`src/features`, `src/app`): React. Só conversa com casos de uso e portas.
- **Composition root** (`src/app/container.ts`): único lugar que escolhe os adaptadores.

**Por que isso facilita um cliente nativo:** domínio e aplicação são TypeScript puro. Num app React Native/Expo, basta escrever novos adaptadores (`ExpoFileStore`, `NativeAudioEngine`) e reaproveitar o resto.

**Decisões-chave** (detalhadas nos ADRs em `docs/adr/`):
- PWA em vez de app nativo (ADR 0001).
- OPFS com fallback para Blob no IndexedDB; metadados no IndexedDB via Dexie (ADR 0002).
- `HTMLMediaElement` como motor de áudio, sem Web Audio (ADR 0003).
- Sync por log de operações com cursor do servidor e relógio lógico híbrido (ADR 0004, proposto).

**Stack:** mantida como você propôs, com ajustes:
- **TypeScript 6.0.x**, não 7.0. O TS 7 (reescrita nativa) já é `latest` no npm, mas o `typescript-eslint` 8.x ainda exige `<6.1` (conferido no npm hoje). Atualizar quando o ecossistema acompanhar.
- **Zustand e Tailwind entram na Fase 1**, não na PoC: a PoC tem uma tela só e não precisava deles. Isso não é troca de stack, é adiar dependências até haver uso concreto.
- **Web Audio** removido da v1 (motivo acima).

---

## 5. Diagrama da arquitetura

```mermaid
flowchart TB
  subgraph UI["UI (React)"]
    Screens["Telas / features\n(library, player, settings…)"]
  end
  subgraph App["Aplicação (TS puro)"]
    Import["importAudioFile"]
    Tracker["ProgressTracker"]
    Sync["SyncEngine (Fase 4)"]
  end
  subgraph Domain["Domínio (TS puro)"]
    Rules["Regras: progresso, retomada,\nformato, conflitos"]
    Ports["Ports: FileStore, LibraryRepository,\nPlaybackRepository, AudioEngine, Clock"]
  end
  subgraph Infra["Infraestrutura (adaptadores)"]
    Dexie["Dexie / IndexedDB\n(metadados, progresso, fila)"]
    OPFS["OPFS\n(arquivos de áudio)"]
    IDBBlob["IndexedDB Blob\n(fallback)"]
    Audio["HTMLAudioElement\n+ Media Session"]
    Supa["Supabase (Postgres + Auth + RLS)\nopcional"]
  end
  SW["Service Worker\n(precache do app shell)"]

  Screens --> Import & Tracker & Sync
  Import & Tracker & Sync --> Rules
  Import & Tracker & Sync --> Ports
  Ports -.implementado por.-> Dexie & OPFS & IDBBlob & Audio & Supa
  SW -. serve offline .-> Screens
```

---

## 6. Modelagem inicial dos dados

### Local (IndexedDB via Dexie)

```mermaid
erDiagram
  BOOK ||--o{ AUDIO_FILE : "tem capítulos"
  BOOK ||--o| PLAYBACK_STATE : "progresso atual"
  BOOK ||--o{ BOOKMARK : ""
  BOOK ||--o{ NOTE : ""
  BOOK ||--o{ LISTENING_SESSION : ""
  COLLECTION }o--o{ BOOK : ""
  BOOK {
    uuid id PK
    string title
    string author
    string description
    uuid coverBlobId
    int createdAt
    int updatedAt
    string hlc "relógio lógico (Fase 4)"
    bool deleted "tombstone (Fase 4)"
  }
  AUDIO_FILE {
    uuid id PK
    uuid bookId FK
    int index "ordem do capítulo"
    string fingerprint UK "identidade física"
    string mimeType
    int sizeBytes
    float durationSec
    string storage "opfs | indexeddb"
  }
  PLAYBACK_STATE {
    uuid bookId PK
    uuid fileId
    float positionSec
    float playbackRate
    bool completed
    int updatedAt
  }
  LISTENING_SESSION {
    uuid id PK "gerado no dispositivo"
    uuid bookId FK
    string deviceId
    int startedAt
    float listenedSec "tempo real ouvido"
    float fromPositionSec
    float toPositionSec
  }
  OUTBOX {
    uuid opId PK
    string entity
    uuid entityId
    json patch
    string hlc
    int attempts
  }
```

Implementado na PoC: `books`, `audioFiles`, `playback`, `blobs` (fallback). As demais tabelas entram nas fases 3–5 como novas `version()` do Dexie, sempre com migração.

**Identidade lógica × física:** `BOOK.id` é a identidade lógica (sincronizada). `AUDIO_FILE.fingerprint` é a identidade física (conteúdo). Em outro dispositivo, o livro pode existir com `AUDIO_FILE` sem bytes locais: a UI mostra "arquivo não está neste dispositivo — importe-o" e, ao importar, o arquivo é **casado pelo fingerprint** ao livro existente.

### Remoto (PostgreSQL / Supabase, Fase 4)

Mesmas entidades, **sem bytes de áudio**. Todas as tabelas têm `user_id uuid not null references auth.users`, `server_seq bigint` (sequência global, usada como cursor de pull), `hlc text`, `deleted boolean`. **RLS** em todas: `using (user_id = auth.uid())` e `with check (user_id = auth.uid())`.

---

## 7. Estratégia de armazenamento de arquivos grandes

1. **Bytes** no OPFS (`navigator.storage.getDirectory()` → `audio/<fileId>`), escritos em **streaming**: `file.stream().pipeTo(handle.createWritable())`. O arquivo nunca fica inteiro em RAM.
2. **Fallback** (iOS < 26 ou OPFS indisponível): `Blob` no IndexedDB. Nunca Base64, nunca LocalStorage.
3. **Reprodução:** `handle.getFile()` devolve um `File` apoiado em disco → `URL.createObjectURL()` → `<audio>`. O navegador lê sob demanda (seek no fim de um arquivo de 3 h funcionou no teste).
4. **Integridade:** ao abrir, compara o tamanho armazenado com o esperado; se divergir, pede reimportação. Na Fase 4, SHA-256 completo opcional ("verificar integridade").
5. **Ordem de escrita:** bytes primeiro, metadados depois. Se faltar espaço no meio da cópia, o arquivo parcial é apagado e o livro não é criado.
6. **Espaço:** `navigator.storage.estimate()` antes de importar (bloquear se `tamanho > quota − uso`), `persist()` depois da primeira importação, tela de gerenciamento de armazenamento com tamanho por livro.
7. **Recuperação:** varredura periódica de órfãos (bytes sem metadados e vice-versa).

---

## 8. Estratégia de sincronização offline-first

**Princípio:** o banco local é a fonte da verdade para a UI. O servidor é um ponto de encontro entre dispositivos, não uma dependência.

```mermaid
sequenceDiagram
  participant UI
  participant Local as IndexedDB (Dexie)
  participant Outbox
  participant Sync as SyncEngine
  participant API as Supabase (RLS)
  UI->>Local: escreve (transação)
  Local->>Outbox: grava operação (mesma transação)
  Note over Sync: gatilhos: abrir app, voltar ao 1º plano,<br/>evento online, a cada N min com app aberto
  Sync->>API: push lote (opId idempotente, hlc)
  API-->>Sync: ack + server_seq
  Sync->>Outbox: remove confirmados
  Sync->>API: pull where server_seq > cursor
  API-->>Sync: mudanças de outros dispositivos
  Sync->>Local: merge por regra da entidade
  Sync->>Local: cursor = maior server_seq
```

- **Fila persistente (outbox):** gravada na mesma transação Dexie da mudança. Sobrevive a fechamento do app.
- **IDs:** UUID v4 gerado no cliente. **Idempotência:** cada operação tem `opId`; o servidor ignora `opId` já aplicado.
- **Retry:** backoff exponencial com jitter (1 s, 2 s, 4 s… até 5 min); reinicia ao voltar online.
- **Relógios diferentes:** a ordenação **não usa relógio de parede**. Cada registro carrega um **Hybrid Logical Clock** (HLC: tempo físico + contador + deviceId), que respeita causalidade mesmo com relógios desajustados. O **cursor de pull é o `server_seq`** do servidor, nunca um timestamp.
- **Exclusões:** *tombstones* (`deleted = true`) sincronizados; limpeza física após todos os dispositivos confirmarem (ou após N dias).
- **Duplicidade:** livros casados por fingerprint dos arquivos; sessões de escuta por UUID.

**Regras de conflito por entidade**

| Entidade | Regra |
|---|---|
| Metadados do livro, marcadores, notas, configurações | Last-writer-wins **por campo**, ordenado por HLC. |
| Marcadores/notas | Conjunto: união; exclusão por tombstone. |
| Sessões de escuta / estatísticas | Imutáveis, união por UUID. Estatística é sempre recalculada a partir das sessões. |
| **Progresso de reprodução** | Ver abaixo. |

**Progresso não usa "maior posição".** Cada dispositivo envia `(position, hlc, deviceId)`. Vence o **mais recente por HLC** (se você voltou 10 min de propósito, isso é a última ação, e vale). Quando o vencedor veio de **outro dispositivo** e difere da posição local em mais de ~30 s, a UI **pergunta** em vez de pular sozinha: *"Você estava em 2:14:05 no Galaxy Tab. Ir para lá?"* — mesmo padrão de leitores de e-book. Isso transforma o conflito ambíguo em uma decisão explícita do usuário.

```mermaid
flowchart LR
  A[Recebe progresso remoto] --> B{HLC remoto > HLC local?}
  B -- não --> K[Mantém local]
  B -- sim --> C{Mesmo arquivo e<br/>diferença < 30 s?}
  C -- sim --> D[Aplica silenciosamente]
  C -- não --> E{Está tocando agora?}
  E -- sim --> F[Guarda como sugestão; não interrompe]
  E -- não --> G[Mostra 'Continuar de X no dispositivo Y?']
```

---

## 9. Principais riscos técnicos

| Risco | Prob. | Impacto | Mitigação | Status |
|---|---|---|---|---|
| Controles da tela de bloqueio param após pausa longa no iOS | Alta | Médio | Teste físico; documentar; retomar do ponto salvo | **Pendente em iPhone** |
| iOS apagar dados do app | Baixa (app na Tela de Início) | Alto | `persist()`, aviso de status, backup/exportação, reimportação por fingerprint | Mitigado parcialmente |
| Usuário importa no Safari e abre o app instalado (armazenamentos diferentes) | Alta | Médio | Guia de instalação antes da importação | A fazer (Fase 2) |
| Perda de progresso ao matar o app | Média | Alto | Save a cada 5 s + eventos | **Validado no Chrome** (perda ≤ 5 s) |
| Arquivos grandes estourarem RAM | Média | Alto | OPFS em streaming + blob URL | **Validado no Chrome** (173 MB) |
| Supabase Free pausado por inatividade | Alta | Baixo (sync é opcional) | App 100% funcional sem sync; backup manual; interface `SyncEngine` | Planejado |
| Conflitos de progresso confusos | Média | Médio | HLC + pergunta explícita | Planejado (Fase 4) |
| Escopo grande demais | Alta | Alto | MVP enxuto e releases `v0.x` | Plano abaixo |
| Vulnerabilidades moderadas em dependências de build (`glob`/`minimatch` via `workbox-build`) | — | Baixo (só em build) | Monitorar com Dependabot | Débito registrado |

---

## 10. Backlog priorizado do MVP (Fases 1–2)

**Must have**
1. Instalação da PWA nos três dispositivos com guia de instalação no iOS.
2. Importação de um ou mais MP3 com validação por *magic bytes* e detecção de duplicados.
3. Agrupamento de múltiplos arquivos em um livro (capítulos por ordem de nome).
4. Biblioteca (lista/grade) com progresso por livro.
5. Player: play/pause, barra de progresso, tempo decorrido/restante/total, ±15/30 s, velocidade 0,5×–3× com tom preservado.
6. Mini player persistente + player em tela cheia.
7. Persistência de progresso (5 s + eventos) e retomada automática.
8. Media Session (tela de bloqueio, fone Bluetooth).
9. Funcionamento 100% offline após instalação.
10. Tela de armazenamento: uso, cota, `persisted`, excluir livro.
11. Tema claro/escuro/automático; i18n pt-BR/en desde o início (estrutura).
12. CI: typecheck, lint, unitários, integração, build, E2E selecionados.

**Should have**
13. Avanço automático para o próximo capítulo.
14. Edição de título/autor.
15. Atalhos de teclado e drag-and-drop no desktop.
16. Verificação de espaço antes da importação.

**Could have (Fase 3)**
17. Capas (ID3/MP4), M4B com capítulos internos, temporizador de sono, marcadores.

---

## 11. Plano de implementação

| Fase | Entregável verificável | Critério de pronto |
|---|---|---|
| **0 (esta)** | Análise + PoC | E2E offline passando; **checklist físico executado nos 3 dispositivos** (abaixo) |
| 1. Fundação | Repo público, ESLint/Prettier, design tokens, layout responsivo, navegação, Dexie com migrações, PWA, CI | Pipeline verde; Lighthouse PWA instalável |
| 2. MVP | Itens 1–12 do backlog | Uso diário real por 1 semana em pelo menos 2 dispositivos; release `v0.1.0` |
| 3. Experiência | Capítulos, metadados, capas, marcadores, notas, sleep timer, M4A/M4B, busca | `v0.2.0` |
| 3.5. Ler e ouvir | Leitor de EPUB/PDF/TXT offline (arquivos do próprio usuário, sem DRM), modelo Obra → Edições (áudio e texto), sincronização por capítulo entre texto e áudio com correção manual, suporte a EPUB 3 Media Overlays | Trocar do áudio para o texto e cair no capítulo certo, offline, nos 3 aparelhos; `v0.3.0` (decidido em 07/12/2026, ver ADR 0005) |
| 4. Sync | Auth opcional, Postgres + RLS, outbox, HLC, conflitos | Teste E2E com dois contextos de navegador; `v0.4.0` |
| 5. Estatísticas | Sessões, metas, calendário | `v0.5.0` |
| 6. Refinamento | A11y, performance, segurança, docs, demo | `v1.0.0` |

**Checklist físico pendente da Fase 0 (precisa de você):**
1. iPhone: versão do iOS (Ajustes → Geral → Sobre).
2. iPhone: instalar na Tela de Início, importar um MP3 longo (> 500 MB, de sua posse), tocar, bloquear a tela por 10 min, usar os controles da tela de bloqueio, pausar 1 min e tentar retomar pela tela de bloqueio.
3. iPhone: modo avião → abrir o app → biblioteca aparece → retomar.
4. Galaxy Tab e Windows: mesmo roteiro (instalação, offline, tela bloqueada/minimizado, fone Bluetooth).
5. Registrar o resultado em `docs/compatibility-matrix.md`.

---

## 12. Estrutura inicial do repositório

Adaptada da sua proposta, removendo pastas sem responsabilidade concreta:

```
bookbybook/
├── .github/workflows/ci.yml
├── docs/
│   ├── adr/                 # decisões de arquitetura
│   ├── pt-BR/               # documentação em português
│   └── compatibility-matrix.md
├── public/                  # ícones, manifest assets
├── scripts/                 # geração de fixtures sintéticos
├── src/
│   ├── domain/              # tipos, regras puras, ports (sem React/Dexie/DOM)
│   ├── application/         # casos de uso
│   ├── infrastructure/
│   │   ├── db/              # Dexie + repositórios
│   │   ├── storage/         # OPFS, IndexedDB-Blob, fingerprint, quota
│   │   └── audio/           # HTMLAudioElement, Media Session
│   ├── features/            # player/, library/, … (hooks e stores locais)
│   ├── app/                 # App, composition root
│   └── styles/
├── tests/
│   ├── unit/  integration/  e2e/  fixtures/  support/
├── supabase/migrations/     # (Fase 4)
├── README.md  CHANGELOG.md  LICENSE  CONTRIBUTING.md  SECURITY.md  (Fase 1)
└── package.json
```

Fontes consultadas: [WebKit — Updates to Storage Policy](https://webkit.org/?p=14403), [WebKit — Full Third-Party Cookie Blocking and More](https://webkit.org/?p=10218), [caniuse — createWritable](https://caniuse.com/mdn-api_filesystemfilehandle_createwritable), [caniuse — FileSystemSyncAccessHandle](https://caniuse.com/mdn-api_filesystemsyncaccesshandle_write), [WebKit bug 198277](https://bugs.webkit.org/show_bug.cgi?id=198277), [Apple Developer Forums 762582](https://developer.apple.com/forums/thread/762582), [MDN — preservesPitch](https://developer.mozilla.org/docs/Web/API/HTMLMediaElement/preservesPitch), [MDN — Storage quotas](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [Supabase — Project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [MacRumors — iOS 26 suporta iPhone 11](https://www.macrumors.com/2025/06/09/ios-26-supports-iphone-11-and-newer/).
