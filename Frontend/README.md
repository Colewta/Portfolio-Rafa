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

URLs inexistentes têm uma página de erro no respectivo ambiente. Os módulos de projetos, categorias, perfil, conteúdo institucional, serviços e redes sociais são apresentados no painel como planejados. A interface pública definitiva e a configuração de produção ficam para etapas posteriores.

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

Os testes cobrem o cliente HTTP, os redirecionamentos e a autenticação, inclusive falhas, expiração, revogação, limpeza de cache e envios concorrentes. Para testes manuais com a API real, use conta fictícia em SQLite temporário com as migrations do projeto. A validação da Etapa 7.1 usou o Chrome em desktop e mobile, o proxy do Vite e o backend local em loopback.
