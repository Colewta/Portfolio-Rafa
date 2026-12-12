# Backend do portfólio da Rafaela

API REST para o portfólio de arquitetura, urbanismo e interiores. A API oferece consultas de projetos publicados, categorias e verificação de saúde em `/api/v1`, além de autenticação administrativa.

A aplicação usa Node.js, TypeScript em modo estrito com ECMAScript Modules, Express, Prisma ORM 7 com SQLite, Zod, Helmet, CORS, Pino e pino-http. O desenvolvimento usa TSX. O ESLint verifica o código e os testes usam Vitest e Supertest.

## Pré-requisitos e execução

Use Node.js 22.13 ou superior na série 22, ou Node.js 24, e npm. Execute os comandos a partir de `PortfolioArq/Backend`.

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

O Prisma aplica a migration versionada a `prisma/dev.db` com os valores de exemplo. O seed cria as categorias Arquitetura, Interiores e Urbanismo se os respectivos slugs ainda estiverem ausentes. A API local utiliza a porta 3000 por padrão.

Para executar o código compilado, rode `npm run build` e `npm start`. Em produção, defina `NODE_ENV=production`, forneça `DATABASE_URL` e `FRONTEND_ORIGIN` e aplique as migrations com `npm run db:deploy` durante a preparação da versão.

## Variáveis de ambiente

| Variável | Uso |
| --- | --- |
| `NODE_ENV` | `development` por padrão. Também aceita `test` e `production`. |
| `PORT` | Porta HTTP entre 1 e 65535. Padrão `3000`. |
| `DATABASE_URL` | Obrigatória na execução. Use uma URL SQLite `file:`, como `file:./prisma/dev.db`. Caminhos relativos partem de `Backend`. |
| `FRONTEND_ORIGIN` | Uma ou mais origens HTTP(S) separadas por vírgulas. Padrão `http://localhost:5173` em desenvolvimento e testes. Obrigatória e restrita a HTTPS em produção. |
| `LOG_LEVEL` | Padrão `info`. Aceita `fatal`, `error`, `warn`, `info`, `debug`, `trace` e `silent`. |
| `SESSION_COOKIE_NAME` | Opcional. Padrão `portfolio_session` em localhost e `__Secure-portfolio_session` quando o cookie exige HTTPS. |
| `SESSION_TTL_HOURS` | Prazo absoluto de 1 a 24 horas. Padrão 24. |
| `SESSION_IDLE_TIMEOUT_MINUTES` | Prazo de inatividade de 1 a 60 minutos. Padrão 60. |
| `SESSION_ACTIVITY_UPDATE_INTERVAL_SECONDS` | Intervalo entre escritas de atividade de 1 a 120 segundos, menor que o prazo de inatividade. Padrão 30. |
| `AUTH_RATE_LIMIT_WINDOW_MINUTES` | Janela de limitação de 1 a 60 minutos. Padrão 15. |
| `AUTH_RATE_LIMIT_MAX_ATTEMPTS` | Limite por conta de 1 a 30 tentativas. Padrão 10. |
| `AUTH_RATE_LIMIT_MAX_IP_ATTEMPTS` | Limite por IP de 1 a 120 tentativas. Padrão 30. |

## Estrutura

```text
Backend/
├── prisma/
│   ├── migrations/
│   ├── schema.prisma
│   └── seed.ts
├── src/
│   ├── config/
│   ├── controllers/
│   ├── lib/
│   ├── middlewares/
│   ├── routes/
│   ├── schemas/
│   ├── services/
│   ├── types/
│   ├── utils/
│   ├── app.ts
│   └── server.ts
├── tests/
├── prisma.config.ts
└── tsconfig.build.json
```

`app.ts` monta o Express. `server.ts` carrega a configuração, instancia o cliente Prisma e gerencia o ciclo de vida do servidor. As rotas encaminham requisições aos controllers, que chamam os serviços. Os middlewares centralizam o tratamento de erros e oferecem validação Zod reutilizável para rotas com corpo JSON. Os testes importam a aplicação e injetam a verificação do banco para manter o SQLite local isolado.

## Banco de dados

- `Category` agrupa projetos e possui slug único.
- `Project` pertence a uma categoria, possui slug único e começa em `DRAFT`. O modelo também aceita `PUBLISHED` e `ARCHIVED`.
- `ProjectImage` referencia um recurso visual de um projeto. Cada imagem registra URL, texto alternativo, tipo, ordem e indicação de capa, com dimensões e legenda opcionais.

O SQLite garante a unicidade dos slugs e as chaves estrangeiras. Uma categoria com projetos associados tem sua exclusão bloqueada. A exclusão de um projeto remove suas imagens do banco. Os enums do Prisma tipam os valores de status e tipo no cliente e são armazenados como texto no SQLite. A regra de uma única imagem de capa por projeto e a consistência de `publishedAt` pertencem às futuras operações de escrita.

O Git deve incluir as migrations. O cliente gerado, o SQLite local e as configurações locais de ambiente são ignorados.

## Verificação de saúde

`GET /api/v1/health` consulta a tabela de categorias. O HTTP 200 indica que a API conseguiu consultar o SQLite com a tabela inicial aplicada.

```json
{
  "data": { "status": "ok", "database": "up", "version": "v1" }
}
```

Se a consulta falhar, a API retorna HTTP 503 com o código `DATABASE_UNAVAILABLE`. Uma rota inexistente retorna HTTP 404 com o código `NOT_FOUND`.

```json
{
  "error": {
    "code": "DATABASE_UNAVAILABLE",
    "message": "Banco de dados indisponível.",
    "requestId": "<identificador da requisição>"
  }
}
```

O identificador acompanha o cabeçalho `X-Request-Id` e os logs, que registram método, status e duração. O parser JSON aceita até 100 KB. O CORS permite as origens configuradas.

## API pública do portfólio

Todas as rotas são `GET` e ficam sob `/api/v1`.

| Rota | Resposta |
| --- | --- |
| `/projects` | Projetos publicados, com filtros e paginação. |
| `/projects/featured` | Projetos publicados em destaque na ordem manual. Aceita `limit` de 1 a 24, com padrão 6. |
| `/projects/:slug` | Detalhe de um projeto publicado. O segmento `featured` é reservado para a rota de destaques. |
| `/categories` | Categorias na ordem manual, incluindo a contagem `projectCount` de projetos publicados. Empates de ordem usam o slug. |
| `/categories/:slug/projects` | Usa o contrato de `/projects`. A categoria vem do caminho. |

### Filtros e paginação

| Parâmetro | Valores e comportamento |
| --- | --- |
| `page` | Inteiro de 1 a 10.000. Padrão 1. |
| `limit` | Inteiro de 1 a 50. Padrão 12 nas listagens paginadas. |
| `category` | Slug da categoria, aceito em `/projects`. |
| `featured` | `true` ou `false`. Quando omitido, inclui ambos. |
| `search` | De 1 a 100 caracteres após remover espaços das pontas. Busca por trecho no título ou no resumo. |
| `year` | Ano exato, inteiro de 1 a 9999. |
| `sort` | `manual` (padrão), `newest`, `oldest` ou `title`. |

Slugs aceitam letras ASCII minúsculas e dígitos, com hífens entre segmentos e até 120 caracteres. As rotas com filtros validados rejeitam parâmetros desconhecidos, valores repetidos e valores fora dos limites. A busca segue o comparador textual do SQLite, com equivalência de maiúsculas e minúsculas para ASCII e sem normalização de acentos.

A ordem `manual` usa `sortOrder` crescente, com desempate pelo slug. `newest` e `oldest` usam a data de publicação em ordem decrescente ou crescente, respectivamente. Projetos com data nula ficam ao fim em ambos. `title` usa a ordenação textual crescente do SQLite. Empates em data ou título usam a ordem manual. O total representa todos os resultados do filtro. Uma página além do fim retorna `data: []`. Quando o filtro tem zero resultados, `totalPages` é zero.

### Exemplos

```powershell
Invoke-RestMethod 'http://localhost:3000/api/v1/projects?category=arquitetura&limit=1'
Invoke-RestMethod 'http://localhost:3000/api/v1/projects/featured?limit=3'
Invoke-RestMethod 'http://localhost:3000/api/v1/projects/vila-jardim'
Invoke-RestMethod 'http://localhost:3000/api/v1/categories'
Invoke-RestMethod 'http://localhost:3000/api/v1/categories/arquitetura/projects?sort=newest'
```

Listagem com os dados fictícios de teste para `GET /api/v1/projects?category=arquitetura&limit=1`.

```json
{
  "data": [
    {
      "id": "demo-casa",
      "title": "Casa Pátio (fictício)",
      "slug": "casa-patio",
      "summary": "Estudo fictício com jardim interno.",
      "year": 2024,
      "location": "Local fictício",
      "featured": true,
      "category": { "id": "cat-arquitetura", "name": "Arquitetura", "slug": "arquitetura" },
      "coverImage": {
        "id": "img-02-render",
        "url": "/demonstracao/casa-render.webp",
        "alt": "Render fictício do pátio interno",
        "caption": "Vista do jardim.",
        "type": "RENDER",
        "width": 1600,
        "height": 900
      }
    }
  ],
  "pagination": { "page": 1, "limit": 1, "total": 2, "totalPages": 2 }
}
```

Destaques usam o mesmo formato dos itens e retornam somente o array em `data`. O detalhe retorna um objeto em `data` com os campos adicionais `description`, `publishedAt` e `images`. As imagens da galeria seguem os mesmos campos da capa, incluindo `type`, `alt`, `caption`, `width` e `height`. A ordenação usa `sortOrder` crescente com desempate por `id`.

```json
{
  "data": {
    "id": "demo-estudio",
    "title": "Vila Jardim (fictício)",
    "slug": "vila-jardim",
    "summary": null,
    "year": 2023,
    "location": null,
    "featured": true,
    "category": { "id": "cat-interiores", "name": "Interiores", "slug": "interiores" },
    "description": null,
    "publishedAt": null,
    "coverImage": null,
    "images": []
  }
}
```

`GET /api/v1/categories` com os dados fictícios.

```json
{
  "data": [
    { "id": "cat-arquitetura", "name": "Arquitetura", "slug": "arquitetura", "description": "Projetos fictícios de arquitetura.", "projectCount": 2 },
    { "id": "cat-interiores", "name": "Interiores", "slug": "interiores", "description": null, "projectCount": 1 },
    { "id": "cat-urbanismo", "name": "Urbanismo", "slug": "urbanismo", "description": null, "projectCount": 0 }
  ]
}
```

### Visibilidade e respostas HTTP

A API aplica `status = PUBLISHED` em todas as consultas e contagens de projetos públicos. `publishedAt` é informativo e sai em ISO 8601 UTC ou como `null`. Projetos com data ausente ou futura continuam públicos quando o status é `PUBLISHED`.

`coverImage` é `null` quando nenhuma imagem está marcada como capa. Com várias imagens marcadas, a API escolhe a primeira por `sortOrder` e `id`. A galeria inclui todos os recursos associados ao projeto. O banco armazena referências e metadados.

| HTTP | Comportamento |
| --- | --- |
| `200` | Consulta bem-sucedida. Listas vazias e categorias com contagem zero são válidas. |
| `400` | `VALIDATION_ERROR` para slug ou parâmetros de consulta inválidos. |
| `404` | `PROJECT_NOT_FOUND` para projeto ausente, em rascunho ou arquivado. `CATEGORY_NOT_FOUND` para categoria ausente no caminho. |
| `500` | `INTERNAL_ERROR` para falhas inesperadas. |

```json
{
  "error": {
    "code": "PROJECT_NOT_FOUND",
    "message": "Projeto não encontrado.",
    "requestId": "2cf56204-a359-43c1-9563-3f59b7434ee6"
  }
}
```

As consultas aproveitam os índices existentes por categoria, status, destaque e ordenação, e o índice de imagens por projeto. As listagens usam as mesmas condições para a página e o total, dentro de uma transação. A seleção de campos inclui apenas a capa nas listagens e carrega a galeria no detalhe.

### Dados demonstrativos

De `Backend/`, execute `npm run test -- tests/portfolio.test.ts`. A suíte aplica as migrations em um SQLite temporário, insere projetos fictícios publicados, em rascunho e arquivados e remove o banco ao terminar. Os caminhos em `/demonstracao/` representam referências fictícias, sem arquivos associados. O banco de desenvolvimento continua usando o seed de categorias.

## Autenticação administrativa

As contas em `AdminUser` têm e-mail único, aparado e convertido para minúsculas antes de armazenar ou consultar. A API retorna apenas `id`, `name` e `email`. Cada `Session` pertence a uma conta e guarda um hash SHA-256 único de um token aleatório de 32 bytes. A exclusão da conta remove suas sessões em cascata. Há índices pela conta e pelos prazos de expiração absoluta e por inatividade.

As senhas de provisionamento e redefinição aceitam 15 a 256 caracteres Unicode. Espaços fazem parte da senha e o texto é verificado como digitado. O hash usa Argon2id com salt aleatório, 19 MiB de memória, 2 iterações e paralelismo 1. O formato PHC guarda o salt e os parâmetros, permitindo verificar hashes válidos com custos diferentes quando a política evoluir. O login faz uma verificação Argon2id mesmo quando a conta é desconhecida e devolve o mesmo HTTP 401 para conta inexistente, desativada ou senha incorreta. [OWASP sobre armazenamento de senhas](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [OWASP sobre autenticação](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)

### Provisionamento e redefinição

Execute em um terminal interativo com acesso autorizado ao SQLite, a partir de `Backend/`.

```powershell
npm run db:deploy
npm run admin:create
```

Informe nome, e-mail, senha e confirmação quando solicitados. Os campos de senha ficam sem eco no terminal. Para redefinir uma senha, execute `npm run admin:reset-password` e informe o e-mail, a nova senha e a confirmação. A troca do hash e a remoção de todas as sessões da conta acontecem na mesma transação. Uma conta existente com o mesmo e-mail impede a criação duplicada.

Com a aplicação já compilada e as dependências de execução instaladas, os comandos equivalentes são `node dist/cli/admin.js create` e `node dist/cli/admin.js reset-password`. Execute as migrations antes do provisionamento e mantenha o acesso ao terminal e ao arquivo SQLite restrito a responsáveis autorizados.

### Rotas sob `/api/v1/auth`

| Método e rota | Entrada e resultado |
| --- | --- |
| `POST /login` | Recebe `{ "email": "...", "password": "..." }` como `application/json`. Cria uma sessão, envia o cookie e retorna `200` com a identidade. |
| `GET /me` | Requer sessão válida. Retorna `200` com a identidade. |
| `POST /logout` | Revoga a sessão indicada pelo cookie, quando houver, e limpa o cookie. Retorna `200` com `{ "data": null }`, inclusive quando a sessão já foi revogada. |
| `POST /logout-all` | Requer sessão válida. Revoga todas as sessões da conta autenticada, limpa o cookie e retorna `200` com `{ "data": null }`. |

As respostas de autenticação incluem `Cache-Control: no-store`. Falhas de validação retornam `400 VALIDATION_ERROR`, credenciais incorretas retornam `401 INVALID_CREDENTIALS`, e rotas que exigem uma sessão válida retornam `401 AUTHENTICATION_REQUIRED` quando ela está ausente, revogada ou expirada. Origem inválida retorna `403 UNTRUSTED_ORIGIN`. Tipo de corpo incorreto no login retorna `415 UNSUPPORTED_MEDIA_TYPE`. O limite de tentativas retorna `429 LOGIN_RATE_LIMITED` com `Retry-After`. Falhas inesperadas, inclusive de banco, seguem o envelope padrão de erro com HTTP `500`.

```json
{
  "data": {
    "id": "id-de-exemplo",
    "name": "Conta fictícia",
    "email": "admin@example.test"
  }
}
```

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "E-mail ou senha inválidos.",
    "requestId": "2cf56204-a359-43c1-9563-3f59b7434ee6"
  }
}
```

### Sessões, cookies e origem

Cada login bem-sucedido gera um novo token e o envia apenas no cookie. O cookie é `HttpOnly`, `SameSite=Strict`, sem `Domain`, com `Path=/api/v1` e vencimento igual ao prazo absoluto da sessão. `Secure` é obrigatório em produção. Desenvolvimento e teste com origens exclusivamente de loopback aceitam HTTP local. O servidor verifica o estado da conta e os prazos a cada uso, agrega as escritas de última atividade e remove sessões vencidas na inicialização e a cada hora. A agregação pode antecipar o vencimento por inatividade em até um intervalo de escrita. O prazo absoluto permanece fixo. [OWASP sobre sessões](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

Para login, logout e logout-all, o servidor exige o cabeçalho `Origin` com correspondência exata em `FRONTEND_ORIGIN`. Origem ausente, nula ou malformada é rejeitada, inclusive com `Referer` presente. O CORS autoriza credenciais para as origens cadastradas na área de autenticação. [OWASP sobre prevenção de CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

Use `credentials: "include"` nas requisições do frontend em portas diferentes. Mantenha as credenciais de sessão no cookie do navegador. Para desenvolvimento, acesse frontend e API com o mesmo hostname, por exemplo `localhost:5173` e `localhost:3000`. Em produção, sirva a API e o frontend na mesma origem HTTPS quando possível.

```js
// email e password são os valores obtidos do formulário.
const api = "http://localhost:3000/api/v1/auth";
const login = await fetch(api + "/login", {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});

const me = await fetch(api + "/me", { credentials: "include" });
const logout = await fetch(api + "/logout", { method: "POST", credentials: "include" });
```

### Limites de login e operação

Os limitadores mantêm contadores independentes por IP e pelo identificador normalizado da conta. As janelas são temporárias e os contadores residem em memória. Reiniciar o processo zera os contadores. A configuração é destinada inicialmente a uma instância. O Express usa o IP da conexão direta, com `trust proxy` desabilitado. Atrás de um proxy nesse modo, clientes podem compartilhar o mesmo limite por IP. [Configuração do express-rate-limit](https://express-rate-limit.mintlify.app/reference/configuration) · [Express atrás de proxies](https://expressjs.com/en/guide/behind-proxies/)

Antes da produção, revise TLS, MFA, topologia e confiança do proxy reverso, proteção de cabeçalhos encaminhados, armazenamento persistente e permissões do SQLite, backups, origens confiáveis e limites de login. As origens autorizadas precisam estar sob controle do projeto. Se a infraestrutura exigir proxy confiável para identificar IPs, valide quais endereços são confiáveis e garanta que o proxy substitua cabeçalhos encaminhados antes de habilitar `trust proxy`.

## Scripts

| Comando | Ação |
| --- | --- |
| `npm run dev` | Gera o cliente Prisma e inicia o servidor com recarga. |
| `npm run build` | Gera o cliente e compila o backend em `dist/`. |
| `npm start` | Executa o servidor compilado. |
| `npm run lint` | Executa o ESLint. |
| `npm run typecheck` | Gera o cliente e verifica a tipagem dos fontes, testes e arquivos Prisma. |
| `npm test` | Gera o cliente Prisma e executa a suíte uma vez. |
| `npm run test:watch` | Gera o cliente Prisma e executa a suíte em modo de observação. |
| `npm run db:generate` | Gera o cliente Prisma. |
| `npm run db:migrate -- --name nome_da_migration` | Cria e aplica uma migration em desenvolvimento. |
| `npm run db:deploy` | Aplica as migrations existentes. |
| `npm run db:seed` | Insere as categorias iniciais. |
| `npm run db:studio` | Abre o Prisma Studio para consultar e editar os dados locais. |
| `npm run admin:create` | Provisiona uma conta administrativa por terminal interativo. |
| `npm run admin:reset-password` | Redefine a senha e revoga as sessões da conta. |
