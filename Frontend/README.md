# PortfolioArq · Frontend

O frontend usa React, TypeScript estrito, Vite e CSS Modules. A Home pública é provisória e aguarda as referências visuais da profissional. A área administrativa tem identidade visual própria, com tokens locais e navegação responsiva.

## Desenvolvimento

Use Node.js 22.13+ ou 24 e instale as dependências com `npm ci` em cada pasta. Em um terminal na raiz do projeto, com o ambiente do backend configurado conforme o [README da API](../Backend/README.md), execute:

```powershell
npm --prefix Backend run dev
```

Em outro terminal, execute:

```powershell
npm --prefix Frontend run dev
```

Abra [http://localhost:5173/admin/login](http://localhost:5173/admin/login). Para provisionar uma conta em um ambiente de desenvolvimento preparado, use `npm --prefix Backend run admin:create` e preencha as informações no terminal interativo.

### Ambiente e proxy

Copie `Frontend/.env.example` para `Frontend/.env.local` se precisar alterar os padrões.

| Variável | Padrão | Finalidade |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api/v1` | Base pública da API. Aceita caminho na origem do frontend ou URL HTTP(S). |
| `API_PROXY_TARGET` | `http://localhost:3000` | Destino de desenvolvimento do proxy do Vite. Disponível apenas no processo do Vite. |

O Vite escuta em `localhost:5173` com porta fixa. O proxy encaminha `/api`, inclusive caminhos relativos de variantes de mídia, e preserva o `Origin` enviado pelo navegador. Use `FRONTEND_ORIGIN=http://localhost:5173` no backend ao configurar a origem explicitamente. O backend compara a origem completa nas escritas administrativas. Variáveis `VITE_` fazem parte do bundle público. [Proxy do Vite](https://vite.dev/config/server-options.html#server-proxy)

A configuração de hospedagem sugerida serve a SPA e encaminha `/api` na mesma origem HTTPS. Configure o fallback para `index.html` nas rotas da SPA e preserve as respostas e os cookies dos caminhos da API. Ao configurar uma origem de API distinta, valide CORS com credenciais, `FRONTEND_ORIGIN` e a compatibilidade de site do cookie `SameSite=Strict`.

## Arquitetura

| Local | Responsabilidade |
| --- | --- |
| `src/app/router/` | Rotas públicas, carregamento sob demanda do painel e proteção de rotas administrativas. |
| `src/app/providers/` | Configuração do QueryClient e remoção de dados privados. |
| `src/services/api/` | Cliente `fetch`, base da API, envelopes de erro, rede e protocolo. |
| `src/features/auth/` | Contrato e validação da sessão, ações de autenticação e mensagens. |
| `src/Components/admin/` | Marca provisória, avisos, estados e diálogo reutilizáveis. |
| `src/layouts/AdminLayout/` | Estrutura do painel, navegação, menu da conta e ações de sessão. |
| `src/pages/` | Home pública, página pública de erro, login e visão geral administrativa. |
| `src/styles/` | Tokens, estilos compartilhados e estados do painel. |
| `src/test/` | Configuração do Vitest e da Testing Library. |

React Router gerencia as rotas. TanStack Query mantém a sessão em memória. React Hook Form, Zod e `@hookform/resolvers` validam o formulário com mensagens em português. Lucide React fornece os ícones. Vitest, jsdom e React Testing Library executam os testes automatizados.

### API e sessão

O cliente HTTP usa `fetch` com credenciais, aceita `AbortSignal`, trata JSON e respostas vazias e preserva status, código e `requestId`. Passe `json` para corpos JSON ou `body` para `FormData`. O navegador define o cabeçalho multipart. A interface traduz erros em mensagens de operação e evita exibir detalhes internos.

A sessão é controlada pelo backend via cookie HttpOnly. A consulta `GET /api/v1/auth/me` confirma a sessão ao entrar na área administrativa e depois de `POST /api/v1/auth/login`. O painel oferece `POST /api/v1/auth/logout` e `POST /api/v1/auth/logout-all`, com confirmação para revogação de todas as sessões. A autorização de cada operação é responsabilidade da API.

A interface diferencia verificação inicial, sessão ativa, ausência de sessão e falha temporária. Ao receber 401 de `/me`, volta ao login e indica sessão encerrada quando havia autenticação confirmada. A verificação ocorre ao montar o painel, ao voltar à janela, ao reconectar e a cada minuto enquanto o painel autenticado estiver ativo em primeiro plano.

### Cache

- Use `['auth', 'session']` para a sessão e chaves iniciadas em `['admin']` para consultas e mutações privadas. Use `['public', recurso, ...]` para dados públicos.
- Inclua filtros, identificadores e paginação nas respectivas chaves. Passe o `signal` da consulta ao cliente HTTP para que o cancelamento alcance o navegador. [Cancelamento no TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)
- Escolha o tempo de atualização de cada recurso conforme sua semântica. Remova ou invalide as chaves afetadas após escritas confirmadas. Se uma operação administrativa retornar 401, revalide a consulta de sessão.
- Consultas comuns podem repetir uma falha de rede ou HTTP 5xx uma vez. A verificação da sessão, escritas e erros permanentes têm zero retentativas automáticas.
- O logout confirmado, a expiração verificada e a troca de conta cancelam consultas em andamento e removem o cache privado. O frontend não persiste credenciais, cookies ou dados privados em armazenamento JavaScript.

### Rotas

| Rota | Conteúdo |
| --- | --- |
| `/` | Home pública provisória com acesso ao login administrativo. |
| `/admin/login` | Formulário de login. Uma sessão válida encaminha para o painel ou para o destino administrativo validado. |
| `/admin` | Visão geral protegida, navegação e gerenciamento de sessão. |
| `/admin/projects` | Biblioteca protegida, com galeria, tabela, filtros e paginação. |
| `/admin/projects/new` | Cadastro de rascunho. |
| `/admin/projects/:id` | Edição e gerenciamento por ID interno. |
| `/admin/projects/:id/images` | Galeria protegida, upload e gerenciamento de imagens. |
| `/admin/categories` | Categorias, contagens, cadastro, edição, exclusão e ordem manual. |

URLs inexistentes têm uma página de erro no respectivo ambiente. A interface pública definitiva e a configuração de produção ficam para etapas posteriores.

## Gerenciamento de projetos

O módulo `src/features/projects/` reúne as páginas de biblioteca e edição, os componentes de resultados e formulários, a validação Zod, os contratos HTTP e as consultas e mutações. O painel reaproveita os tokens, o diálogo nativo e os avisos administrativos. A entrada das rotas continua sob demanda.

### Listagem e ordem manual

A listagem envia `page`, `limit`, `search`, `category` (slug), `status`, `featured`, `year` e `sort` ao backend, conforme os filtros. A URL preserva a seleção após recarga. A busca por título ou resumo e o ano têm debounce de 320 ms. Filtros, ordenação e tamanho da página retornam à primeira página. A galeria e a tabela compartilham os mesmos resultados. Somente a preferência de visualização é registrada no armazenamento local.

A ordenação manual usa prioridades numéricas. Menores valores aparecem primeiro, com o slug como desempate. Selecione **Editar ordem manual** e salve as mudanças explicitamente. O lote contém apenas IDs cuja prioridade foi alterada na página. Projetos fora do lote mantêm suas prioridades. A classificação e a paginação são calculadas no servidor.

### Formulários e regras

Criação e edição usam React Hook Form e Zod. O título e uma categoria existente são obrigatórios. O cadastro gera um rascunho e abre a edição pelo ID retornado. O PATCH de edição contém campos alterados e envia `null` para limpar resumo, descrição, ano ou localização. O slug só pode mudar em rascunho. O texto de descrição preserva quebras de linha. A navegação interna apresenta confirmação quando há alterações pendentes. Para fechar ou recarregar a aba, o navegador oferece seu próprio aviso.

- Um rascunho pode ser publicado. Um publicado pode ser despublicado ou arquivado. Um arquivado pode voltar para rascunho pelo endpoint de despublicação.
- A publicação avisa que o projeto se tornará visível. Para mudar de status ou excluir, salve ou descarte as alterações locais primeiro.
- A marca de destaque pode existir em qualquer status. Apenas projetos publicados participam dos destaques públicos.
- A exclusão definitiva exige confirmação do título e está disponível somente para rascunhos sem imagens associadas.

A capa usa as variantes `thumbnail` e `medium` da API administrativa, com tratamento para capas ausentes ou indisponíveis. A edição mostra capa e contagem de imagens. A aba Galeria de imagens abre o gerenciamento de mídia do projeto. A listagem de categorias oferece links para os projetos associados.

### Contratos e cache

| Método e caminho relativo a `/api/v1/admin` | Uso |
| --- | --- |
| `GET /projects` e `GET /projects/:id` | Listagem paginada e detalhe. |
| `POST /projects` e `PATCH /projects/:id` | Cadastro e alterações parciais. |
| `POST /projects/:id/publish`, `/unpublish` e `/archive` | Transições de status. |
| `PATCH /projects/reorder` e `DELETE /projects/:id` | Ordem manual em lote e exclusão com resposta 204. |
| `GET /categories` | Classificação e filtros a partir das categorias existentes. |

As consultas privadas usam chaves com prefixo `['admin']` e cancelamento por `AbortSignal`. Cada escrita sincroniza listas, detalhes e categorias afetadas. As chaves públicas de projetos, Home e categorias são invalidadas quando a alteração afeta os respectivos dados publicados. As operações esperam a resposta da API antes de apresentar sucesso. Um 401 administrativo limpa os dados privados e consulta a sessão novamente. Resultados de escritas iniciadas em uma sessão encerrada são ignorados. [Invalidação no TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/invalidations-from-mutations)

## Gerenciamento de imagens e galerias

A aba **Galeria de imagens** está disponível na edição de um projeto salvo. Ela compartilha a navegação e a identidade administrativa do painel. A confirmação de saída protege alterações do formulário, metadados, ordem local e arquivos ainda na fila.

O módulo `src/features/media/` reúne a rota carregada sob demanda, schemas de metadados e respostas, validação de arquivos, fila local, transportes, consultas e mutações. Os componentes reutilizam diálogos, avisos, botões, controles e tokens do painel.

### Seleção, preview e limites

| Limite padrão | Valor |
| --- | --- |
| Formatos | JPEG, PNG e WebP estáticos |
| Tamanho individual | 25 MiB |
| Lote | Até quatro arquivos e 100 MiB de imagens |
| Resolução | Até 50 megapixels e 12.000 px por dimensão |
| Metadados | Texto alternativo obrigatório de até 300 caracteres e legenda opcional de até 500 |

O servidor é a fonte de verdade e seus limites podem ser configurados independentemente. A seleção usa o explorador de arquivos ou arraste nativo. O frontend verifica extensão, MIME, tamanho e um trecho limitado do cabeçalho. Se não puder determinar as dimensões com essa leitura, o arquivo pode seguir para validação do servidor com a prévia local indisponível. O conteúdo original segue sem compressão pelo navegador. As prévias usam URLs de objeto revogadas no descarte, na confirmação do envio ou ao sair da página. Os arquivos ficam na fila local em memória.

### Transferência, processamento e recuperação

A fila divide os arquivos em lotes sequenciais. Cada lote envia `files` como campo repetido e `metadata` como array JSON na mesma ordem. O navegador define o boundary. O progresso é medido pelos eventos de `XMLHttpRequest` e ponderado pelo tamanho dos arquivos para o total, quando mensurável. Ao terminar de transferir, o painel mostra processamento sem estimativa até receber a confirmação do backend. A atomicidade vale por lote. [Eventos de progresso no XMLHttpRequest](https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/upload)

Uploads e outras escritas exigem ação explícita para repetir. Lotes já confirmados saem da fila de reenvio. Depois de cancelamento ou resposta incerta, consulte a galeria, retire arquivos já salvos e confirme a liberação de reenvio. O contrato atual não identifica com certeza as imagens de um lote cuja resposta se perdeu. O encerramento da sessão interrompe as requisições de upload ativas, limpa o cache e descarta a fila local. Depois de entrar novamente, consulte a galeria para verificar o que foi salvo.

### Operações e contratos

| Caminho sob `/api/v1/admin` | Métodos e uso |
| --- | --- |
| `/projects/:id/images` | GET para carregar a galeria e POST para enviar um lote multipart. |
| `/projects/:id/images/:imageId` | GET para o detalhe, PATCH para os metadados alterados e DELETE para excluir. |
| `/projects/:id/images/reorder` | PATCH transacional com as prioridades que mudaram, até 100 itens. |
| `/projects/:id/cover` | PUT com `imageId` para selecionar a capa e DELETE para retirar a marcação. |
| `/media/:imageId/:variant` | GET autenticado para `thumbnail`, `medium`, `large` e `original`, quando disponíveis. |

A reordenação permite arrastar ou usar as setas e salvar explicitamente. O painel compara IDs e prioridades com a galeria mais recente antes de escrever. O contrato ainda permite mudanças concorrentes no intervalo entre essa consulta e o PATCH. Quando uma ordem exige mais de 100 alterações, mova intervalos menores e salve em etapas. Editar o tipo de uma imagem preserva as variantes e o perfil de processamento existentes. A exclusão remove o registro da galeria e o backend pode concluir depois a limpeza física.

Miniaturas gerenciadas usam variantes administrativas. Desenhos técnicos são exibidos sem cortes. O visualizador carrega a variante grande da imagem selecionada e oferece navegação, zoom e informações técnicas. O download do original usa o endereço autenticado e a resposta de anexo do backend. Imagens legadas exibem somente os recursos disponíveis.

As chaves `['admin', 'media', id, ...]` isolam galerias e detalhes. Escritas confirmadas sincronizam a galeria, o projeto, as listagens administrativas e as consultas públicas pertinentes. Cancelamento, revisões da sessão e o tratamento central de 401 evitam que uma operação antiga restaure cache privado após logout ou troca de conta.

## Gerenciamento de categorias

O módulo `src/features/categories/` é carregado sob demanda. Ele reúne o contrato HTTP, a validação, a consulta compartilhada com os formulários de projetos, as mutações, os diálogos e a tela administrativa.

| Método e caminho sob `/api/v1/admin` | Uso |
| --- | --- |
| `GET /categories` | Lista ordenada e contagens de todos os status e de publicados. |
| `GET /categories/:id` | Detalhes para edição. |
| `POST /categories` | Cria uma categoria e gera o slug quando omitido. |
| `PATCH /categories/:id` | Atualiza só campos alterados. |
| `DELETE /categories/:id` | Exclui categoria vazia e retorna 204. |
| `PATCH /categories/reorder` | Persiste até 100 prioridades em uma transação. |

O nome é obrigatório. A descrição pode ser limpa com `null`. Alterar o nome preserva o slug. Alterar o slug mantém os vínculos por ID e pode invalidar URLs e filtros compartilhados. Os diálogos pedem confirmação antes de descartar alterações. Categorias com projetos em qualquer status bloqueiam a exclusão. Um conflito devolvido pela API atualiza as contagens exibidas.

**Visualizar projetos** abre `/admin/projects?category=<slug>`, sem filtro por status. Os indicadores são calculados das contagens devolvidas pela API. A ordem pode ser ajustada por arraste ou pelas setas e só é enviada ao salvar. O frontend relê a lista antes da escrita e confirma a ordem depois. Mudanças concorrentes ainda podem ocorrer entre as requisições, pois o contrato não possui uma precondição de versão.

As consultas privadas de categorias usam a família `['admin', 'categories']`. A lista alimenta tanto os filtros quanto os formulários de projetos. Escritas atualizam as consultas de categorias afetadas e invalidam as relacionadas a projetos quando nome ou slug mudam. As operações de projetos continuam atualizando as contagens. O mecanismo central cancela ou descarta resultados privados após encerramento da sessão. As operações de escrita exigem ação explícita para uma nova tentativa.

Os testes da Etapa 7.4 cobrem os formulários, a navegação filtrada, a ordenação, a regra de exclusão, conflitos e expiração da sessão. A integração de navegador usa conta fictícia e SQLite temporário.

## Scripts e verificações

Execute os scripts a partir de `Frontend/`.

| Comando | Resultado |
| --- | --- |
| `npm run dev` | Inicia o Vite com proxy local. |
| `npm run typecheck` | Verifica a tipagem estrita. |
| `npm run lint` | Executa o ESLint. |
| `npm test` | Executa a suíte com mocks controlados de `fetch`. |
| `npm run test:watch` | Executa a suíte em modo de observação. |
| `npm run build` | Verifica os tipos e gera `dist/`. |
| `npm run preview` | Visualiza o bundle produzido, para conferir os arquivos estáticos. |

Os testes cobrem autenticação, projetos e galeria, incluindo validação preliminar, lotes multipart, progresso, cancelamento, sessão durante upload, edição de metadados, reordenação e capa. Para testes manuais com a API real, use conta fictícia em SQLite temporário com as migrations do projeto. A validação da Etapa 7.1 usou o Chrome em desktop e mobile, o proxy do Vite e o backend local em loopback.
