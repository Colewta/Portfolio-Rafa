# Backend do portfólio da Rafaela

API REST para o portfólio de arquitetura, urbanismo e interiores. A API oferece consultas de projetos publicados, categorias e verificação de saúde em `/api/v1`, além de autenticação, gerenciamento administrativo e mídia de projetos.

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
| `STORAGE_LOCAL_PATH` | Diretório privado dedicado. Padrão `./storage`, relativo ao `Backend`. |
| `STORAGE_MIN_FREE_MB` | Reserva livre no disco, em MiB. Padrão 256, além da estimativa dos lotes simultâneos. |
| `STORAGE_TEMP_FILE_TTL_HOURS` | Idade mínima para o comando aplicar limpezas. Padrão 24 horas. |
| `UPLOAD_MAX_FILE_SIZE_MB` | Limite individual, em MiB. Padrão 25. |
| `UPLOAD_MAX_FILES` | Número máximo de arquivos por requisição. Padrão 4. |
| `UPLOAD_MAX_TOTAL_SIZE_MB` | Limite agregado dos bytes dos arquivos, em MiB. Padrão 100. Deve comportar o limite individual. |
| `IMAGE_MAX_PIXELS` | Limite de pixels por entrada. Padrão 50.000.000. |
| `IMAGE_MAX_DIMENSION` | Limite de largura ou altura por entrada. Padrão 12.000 pixels. |
| `IMAGE_PROCESSING_CONCURRENCY` | Lotes simultâneos no processo, de 1 a 4. Padrão 2. |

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

O SQLite garante a unicidade dos slugs e as chaves estrangeiras. Uma categoria com projetos associados tem sua exclusão bloqueada. A API administrativa só exclui rascunhos sem imagens. Os enums do Prisma tipam os valores de status e tipo no cliente e são armazenados como texto no SQLite. Um índice parcial garante no máximo uma capa por projeto. As rotas de publicação controlam `publishedAt`.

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

Cada login bem-sucedido gera um novo token e o envia apenas no cookie. O cookie é `HttpOnly`, `SameSite=Strict`, sem `Domain`, com `Path=/api/v1` e vencimento igual ao prazo absoluto da sessão. `Secure` é obrigatório em produção. Desenvolvimento e teste com origens exclusivamente de loopback aceitam HTTP local. O servidor verifica o estado da conta e os prazos a cada uso, agrega as escritas de última atividade nas operações sob `/api/v1/admin` e remove sessões vencidas na inicialização e a cada hora. `GET /api/v1/auth/me` checa a conta, a revogação, a expiração absoluta e a inatividade sem renovar `lastActivityAt`. As verificações periódicas do painel são passivas. A agregação pode antecipar o vencimento por inatividade em até um intervalo de escrita. O prazo absoluto permanece fixo. [OWASP sobre sessões](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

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

## Gerenciamento administrativo

Todas as rotas sob `/api/v1/admin` exigem o cookie de uma conta administrativa ativa com sessão válida e retornam `Cache-Control: no-store`. Para escritas, a origem completa precisa constar em `FRONTEND_ORIGIN`. O navegador envia `Origin`; use `credentials: "include"` em chamadas entre portas. Envie `Content-Type: application/json` ao enviar JSON. As exclusões e as transições aceitam corpo ausente ou objeto vazio. O limite do corpo administrativo é 100 KB.

| Método e caminho sob `/api/v1/admin` | Resultado |
| --- | --- |
| `GET /projects` | `200` com listagem paginada de todos os status, capa e contagem de imagens. |
| `GET /projects/:id` | `200` com detalhes, capa e galeria ordenada. |
| `POST /projects` | `201` com o projeto criado como `DRAFT`. |
| `PATCH /projects/:id` | `200` com o projeto atualizado. |
| `DELETE /projects/:id` | `204` para rascunhos sem imagens associadas. |
| `POST /projects/:id/publish` | `200` com o projeto publicado. |
| `POST /projects/:id/unpublish` | `200` com o projeto em rascunho. |
| `POST /projects/:id/archive` | `200` com o projeto arquivado. |
| `PATCH /projects/reorder` | `204` após reordenar o subconjunto informado. |
| `GET /categories` | `200` com categorias em ordem manual e contagens total e publicada. |
| `GET /categories/:id` | `200` com a categoria e ambas as contagens. |
| `POST /categories` | `201` com a categoria criada. |
| `PATCH /categories/:id` | `200` com a categoria atualizada. |
| `DELETE /categories/:id` | `204` para categorias sem projetos em qualquer status. |
| `PATCH /categories/reorder` | `204` após reordenar o subconjunto informado. |

Os parâmetros de caminho usam IDs internos. A listagem administrativa de projetos aceita `page`, `limit`, `search`, `category` (slug), `featured`, `year` e `sort` com as mesmas regras públicas, além de `status=DRAFT|PUBLISHED|ARCHIVED`. Sem filtro de status, aparecem os três. Uma consulta paginada de rascunhos pode usar `GET /api/v1/admin/projects?status=DRAFT&category=arquitetura&sort=manual&page=1&limit=12`.

### Campos editáveis

| Recurso | Campos de criação e edição |
| --- | --- |
| Projeto | `title` (até 180 caracteres), `categoryId`, `slug`, `summary` (até 500), `description` (até 16.000), `year` (inteiro de 1 a 9999), `location` (até 200), `featured` (booleano) e `sortOrder`. A criação exige título e categoria existente. |
| Categoria | `name` (até 120 caracteres), `slug`, `description` (até 2.000) e `sortOrder`. A criação exige nome. |

Em projetos, `summary`, `description`, `year` e `location` aceitam `null`. Em categorias, apenas `description` aceita `null`. Um `PATCH` precisa de pelo menos um campo editável e preserva os campos omitidos. Apenas valores JSON do tipo declarado passam pela validação. Campos internos, incluindo `status` e `publishedAt`, são rejeitados. O campo `sortOrder` aceita inteiros de 0 a 2.147.483.647. `featured` assume `false` e `sortOrder` assume 0 na criação quando omitidos.

Os textos são tratados como conteúdo textual. O frontend deve renderizá-los como texto e evitar injetar HTML não sanitizado.

Sem slug explícito, a API remove acentos, converte o texto para minúsculas e separa os segmentos com hífens. Por exemplo, `Habitação e Requalificação Urbana` gera `habitacao-e-requalificacao-urbana`. Slugs têm até 120 caracteres, obedecem ao formato público e são únicos por entidade. Uma colisão automática usa os sufixos `-2`, `-3` etc. Uma colisão explícita retorna `409`. `featured` é reservado para projetos. Renomear um recurso preserva seu slug. Alterar o slug de projeto requer status `DRAFT`. A troca de um slug usado antes em produção pode invalidar URLs compartilhadas, pois esta etapa ainda não mantém redirecionamentos.

### Publicação e ordenação

| Estado atual | Publicar | Despublicar | Arquivar |
| --- | --- | --- | --- |
| `DRAFT` | `PUBLISHED` com data atual | Idempotente | `409` |
| `PUBLISHED` | Idempotente | `DRAFT` com data nula | `ARCHIVED` com a última data |
| `ARCHIVED` | `409` | `DRAFT` com data nula | Idempotente |

A publicação exige título, slug e categoria válidos. A capa é opcional. Apenas projetos `PUBLISHED` aparecem publicamente. Um rascunho ou arquivado pode guardar a marca de destaque. Ao publicar, ele entra na lista pública de destaques.

A reordenação recebe de 1 a 100 itens, cada um com um ID distinto e um `sortOrder` válido. A transação aplica o lote inteiro ou desfaz todas as alterações se houver erro. Os demais recursos mantêm sua ordem. Empates usam o slug nas listagens e o ID nas galerias.

```json
{
  "items": [
    { "id": "demo-casa", "sortOrder": 1 },
    { "id": "demo-pavilhao", "sortOrder": 2 }
  ]
}
```

### Exemplo de criação e resposta

Exemplo de `POST /api/v1/admin/projects`.

```json
{
  "title": "Habitação",
  "categoryId": "cat-arquitetura",
  "summary": "Estudo de habitação coletiva.",
  "featured": true
}
```

Resposta HTTP `201`.

```json
{
  "data": {
    "id": "projeto-de-exemplo",
    "title": "Habitação",
    "slug": "habitacao",
    "summary": "Estudo de habitação coletiva.",
    "description": null,
    "category": { "id": "cat-arquitetura", "name": "Arquitetura", "slug": "arquitetura" },
    "status": "DRAFT",
    "featured": true,
    "year": null,
    "location": null,
    "sortOrder": 0,
    "imageCount": 0,
    "coverImage": null,
    "images": [],
    "publishedAt": null,
    "createdAt": "2026-12-13T12:00:00.000Z",
    "updatedAt": "2026-12-13T12:00:00.000Z"
  }
}
```

O detalhe e as escritas de projeto usam esse formato. A listagem omite `description` e `images` e inclui `pagination` ao lado de `data`. A categoria inclui `id`, `name`, `slug`, `description`, `sortOrder`, `projectCount`, `publishedProjectCount`, `createdAt` e `updatedAt`.

### Erros e integridade

| HTTP | Códigos usuais |
| --- | --- |
| `400` | `VALIDATION_ERROR` ou `INVALID_JSON`. |
| `401` | `AUTHENTICATION_REQUIRED`. |
| `403` | `UNTRUSTED_ORIGIN`. |
| `404` | `PROJECT_NOT_FOUND` ou `CATEGORY_NOT_FOUND`. |
| `409` | `PROJECT_SLUG_CONFLICT`, `CATEGORY_SLUG_CONFLICT`, `PROJECT_SLUG_LOCKED`, `INVALID_PROJECT_STATUS_TRANSITION`, `PROJECT_DELETE_NOT_ALLOWED`, `CATEGORY_IN_USE` ou `CONCURRENT_CONTENT_CHANGE`. |
| `413` / `415` | Corpo excede o limite ou formato de corpo incompatível. |
| `500` | `INTERNAL_ERROR`. |

O envelope de erro inclui `error.code`, `error.message` e `error.requestId`. Logs de escrita registram o administrador, o recurso ou tamanho do lote, a operação e o resultado. Relacione-os ao log HTTP por meio do identificador da requisição.

A migration `20261213120000_single_project_cover` cria um índice único parcial em `ProjectImage.projectId` condicionado a `isCover = true`. Cada projeto pode ter várias imagens comuns e zero ou uma capa. A restrição está declarada no schema via `partialIndexes`, recurso Preview do Prisma 7.10.1, e deve constar na comparação de schema ao preparar futuras migrations. Use o ID da imagem em consultas que exigem unicidade. Ao buscar a capa por projeto, inclua `isCover = true` na consulta. [Índices parciais no Prisma](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/indexes#configuring-partial-indexes-with-where)

Antes de aplicar a migration em outro banco existente, confira possíveis duplicidades. Caso a consulta retorne resultados, resolva as capas com o responsável pelos dados antes de aplicar. O índice falha diante de duplicidades e não descarta registros.

```sql
SELECT projectId, COUNT(*) AS total
FROM ProjectImage
WHERE isCover = true
GROUP BY projectId
HAVING COUNT(*) > 1;
```

Os endpoints exibem os metadados das imagens existentes. A galeria é gerenciada pelos endpoints de imagens. A exclusão definitiva de projetos aceita apenas rascunhos sem imagens. Categorias com projetos associados são protegidas pela chave estrangeira.

## Galeria de projetos e arquivos de mídia

Multer recebe os arquivos multipart em disco e Sharp decodifica JPEG, PNG e WebP estáticos. A API compara o MIME fornecido com a assinatura e o formato detectado, limita campos, bytes e dimensões e rejeita imagens inválidas, animadas ou fora da lista. O armazenamento usa IDs do servidor e chaves relativas. [OWASP File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) · [Segurança do Sharp](https://sharp.pixelplumbing.com/security/) · [Multer](https://github.com/expressjs/multer)

O provedor local guarda temporários em `staging/<lote>/` e versões definitivas em `projects/p-<projeto>/<lote>/<imagem>/`, sob `STORAGE_LOCAL_PATH`. Use um volume dedicado, persistente, privado e gravável pela conta do backend. O diretório padrão está no `.gitignore`. Mantenha qualquer volume configurado fora do frontend e do Git. As rotas consultam o SQLite antes de abrir os arquivos por meio da interface de armazenamento. O original é preservado byte a byte. `ProjectImage` guarda os metadados do original, e `ProjectImageVariant` usa unicidade por imagem, variante e formato. Imagens legadas continuam com suas URLs cadastradas.

### Rotas

Os caminhos administrativos partem de `/api/v1/admin` e exigem sessão ativa. As escritas exigem `Origin` confiável. As respostas administrativas usam `Cache-Control: no-store`.

| Método e caminho | Resultado |
| --- | --- |
| `GET /projects/:projectId/images` | Galeria em ordem de apresentação. |
| `POST /projects/:projectId/images` | Upload multipart. Retorna `201` com o lote. |
| `GET /projects/:projectId/images/:imageId` | Metadados de uma imagem pertencente ao projeto. |
| `PATCH /projects/:projectId/images/:imageId` | Edita `alt`, `caption`, `type` ou `sortOrder`. Exige ao menos um campo. `caption` aceita `null`. |
| `DELETE /projects/:projectId/images/:imageId` | Exclui o registro e inicia a limpeza física. Retorna `204`. |
| `PATCH /projects/:projectId/images/reorder` | Reordena até 100 imagens em transação com `{ "items": [{ "id": "...", "sortOrder": 0 }] }`. Retorna `204`. |
| `PUT /projects/:projectId/cover` | Seleciona a capa com `{ "imageId": "..." }`. Repetir o mesmo ID é idempotente. |
| `DELETE /projects/:projectId/cover` | Limpa a capa e preserva a imagem. Retorna `204`. |
| `GET /media/:imageId/:variant` | Abre uma variante ou entrega `original` como anexo. |

A rota pública `GET /api/v1/media/:imageId/:variant` aceita `thumbnail`, `medium` e `large` de projetos `PUBLISHED`. O servidor verifica publicação e existência do arquivo em todas as requisições, inclusive condicionais. O cache exige revalidação com `ETag`. `HEAD` retorna os cabeçalhos sem transferir o arquivo. O CORP da mídia pública permite carregamento em outra origem. A mídia administrativa usa CORP same-site e CORS com credenciais para as origens autorizadas. Visitantes podem conservar cópias que já baixaram.

### Upload e variantes

Repita o campo de arquivo `files` e envie um único campo de texto `metadata` com um array JSON na mesma ordem e quantidade. Cada entrada exige `alt` de 1 a 300 caracteres e `type` do enum visual. `caption` é opcional, aceita `null` e tem até 500 caracteres. As imagens entram após as existentes. O banco aceita no máximo uma capa por projeto. Excluir a capa deixa o projeto sem marcação até uma nova seleção.

Exemplo em PowerShell com um cookie jar da sessão administrativa obtido previamente e mantido fora do Git. Substitua o caminho e o ID pelo arquivo e projeto desejados.

```powershell
$projectId = 'id-do-projeto'
$cookieJar = Join-Path $env:TEMP 'portfolio-session.cookies'
$metadata = Join-Path $env:TEMP 'portfolio-upload-metadata.json'
$json = ConvertTo-Json -InputObject @(@{ alt = 'Planta do pavimento'; type = 'PLAN' }) -Compress
[IO.File]::WriteAllText($metadata, $json, [Text.UTF8Encoding]::new($false))
curl.exe -b $cookieJar -H 'Origin: http://localhost:5173' -F 'files=@C:/Imagens/planta.png;type=image/png' -F "metadata=<$metadata" "http://localhost:3000/api/v1/admin/projects/$projectId/images"
```

| Variante WebP | Maior lado | Qualidade do perfil visual |
| --- | --- | --- |
| `thumbnail` | 480 px | 82 |
| `medium` | 1280 px | 86 |
| `large` | 2560 px | 90 |

A geração mantém proporção e transparência, corrige orientação EXIF e converte para sRGB. Imagens pequenas mantêm o tamanho e variantes públicas saem sem EXIF ou ICC da entrada. Plantas, cortes, elevações e diagramas usam WebP lossless. O perfil de processamento usado fica registrado. Uma alteração editorial de tipo preserva esse perfil e os arquivos gerados.

Cada imagem gerenciada mantém o campo `url` público apontando para `large` e acrescenta `variants`, cujas entradas incluem variante, URL, largura, altura, formato e tamanho. As listagens de projetos continuam com a capa e o detalhe fornece a galeria. Para o frontend, use larguras reais em `srcset`, declare `sizes` de acordo com o layout, aplique lazy loading a imagens abaixo da dobra e dê prioridade à imagem principal. Elimine larguras repetidas ao montar um `srcset` de imagens pequenas.

```json
{
  "kind": "medium",
  "url": "/api/v1/media/id-da-imagem/medium",
  "width": 1280,
  "height": 640,
  "format": "webp",
  "sizeBytes": 105858
}
```

### Correlação da criação integrada

`POST /api/v1/admin/projects` aceita `clientId` opcional, um UUID v4 reservado pelo painel. Se o mesmo identificador já existir, a criação retorna HTTP 409 com `PROJECT_CREATE_ID_CONFLICT`. Consulte o projeto pelo UUID para confirmar uma resposta perdida. Sem `clientId`, o Prisma continua gerando o ID.

Cada item de `metadata` no upload multipart também pode conter `clientId`, reservado para aquela imagem. A confirmação pode ser conferida pela lista administrativa da galeria. IDs repetidos no mesmo corpo são inválidos. O conflito com uma imagem já gravada retorna HTTP 409 com `IMAGE_UPLOAD_ID_CONFLICT` e o lote falho é compensado. Os endpoints de edição não aceitam `clientId`. Os índices existentes sustentam a unicidade, e o fluxo segue com uma transação por lote.

### Consistência e manutenção

O backend valida os itens, gera variantes em staging e grava os arquivos definitivos antes de registrar o lote em uma transação curta. Uma falha reverte o lote e tenta remover os arquivos escritos. A exclusão retira a autorização de acesso e grava as chaves em `MediaDeletion` na mesma transação. Falhas de remoção física ficam pendentes para nova tentativa.

```powershell
npm run media:maintenance
npm run media:maintenance -- --apply
```

O modo padrão relata arquivos ausentes, órfãos, temporários abandonados, pendências e falhas. `--apply` limpa arquivos gerenciados mais antigos que o TTL, repete exclusões elegíveis e preserva referências válidas e uploads ativos. O PID do processo proprietário fica registrado em staging. Use o comando no mesmo host e namespace de processos do serviço. Volumes compartilhados entre hosts ou contêineres exigem outra coordenação. Um PID reutilizado pode adiar a limpeza de um lote abandonado. Registros com arquivos ausentes requerem recuperação de backup ou exclusão explícita.

A geração acontece durante o upload, com limite de concorrência, limite de 20 requisições por minuto por administrador e checagem de espaço livre. Imagens grandes aumentam a latência e o uso de CPU. Um worker poderá processar os lotes em uma etapa futura. Em produção, monitore capacidade e I/O do volume e faça backups coordenados do SQLite e dos arquivos. Os erros preservam `error.code`, `error.message` e `error.requestId`. Entre os códigos estão `IMAGE_CORRUPT` (400), `IMAGE_NOT_FOUND` e `MEDIA_NOT_FOUND` (404), `IMAGE_COVER_CONFLICT` (409), limites de arquivos e pixels (413), `IMAGE_FORMAT_NOT_ALLOWED` (415), `IMAGE_PROCESSING_BUSY` (429), `MEDIA_STORAGE_ERROR` (500) e `MEDIA_STORAGE_FULL` (507).

## Conteúdo institucional

O perfil profissional, os textos do site e os contatos públicos são editados separadamente das contas administrativas. O backend publica os campos do perfil e do site assim que são salvos. Serviços e links sociais são criados ocultos por padrão e só aparecem na API pública quando `isVisible` é verdadeiro.

### Modelos e inicialização

- `ProfessionalProfile` guarda identidade profissional, apresentação e contatos explicitamente públicos.
- `SiteSettings` guarda textos institucionais, títulos de seções e SEO básico.
- `SocialLink` e `Service` aceitam vários registros e ordenam por `sortOrder`, com desempate por `id`.

O perfil e o site são singletons. A [migration institucional](prisma/migrations/20261213140000_institutional_content/migration.sql) combina chave primária e `CHECK` do SQLite para permitir somente `id = 'portfolio'`. Preserve os dois `CHECK` se uma futura migration reconstruir essas tabelas, além do índice parcial de capa em `ProjectImage`. O primeiro `PATCH` usa upsert. O seed também inicializa os dois registros com valores neutros e preserva valores já gravados. Leituras funcionam antes do seed e não criam registros. Textos e contatos ausentes são `null`, a disponibilidade padrão é `UNSPECIFIED` e listas sem resultados são `[]`.

### Endpoints públicos

| Método e caminho | Conteúdo |
| --- | --- |
| `GET /api/v1/profile` | Perfil público completo, incluindo biografia e contatos cadastrados explicitamente. |
| `GET /api/v1/site` | Configurações textuais, SEO, links sociais visíveis e serviços visíveis. |
| `GET /api/v1/home?limit=6` | Perfil resumido, textos do site, destaques, serviços, links sociais e contatos. |

A Home usa o mesmo critério de `GET /api/v1/projects/featured`. `limit` aceita inteiros de 1 a 24, com padrão 6. Só entram destaques `PUBLISHED`; cada projeto conserva a representação pública da capa, inclusive variantes de mídia quando presentes. A galeria completa permanece no detalhe público do projeto. Para a Home, `profile` inclui nome, título, resumo, localização e disponibilidade. `contact` contém `publicEmail`, `publicPhone` e `whatsapp`. Biografia longa fica em `/profile`. `site` contém os textos e o SEO, e as listas aparecem separadamente em `services` e `socialLinks`.

As respostas usam `Cache-Control: no-cache` para revalidação antes de reutilização. Uma configuração ausente continua retornando `200` com o mesmo contrato.

### Endpoints administrativos

Os caminhos abaixo começam em `/api/v1/admin`. As leituras e escritas exigem sessão administrativa ativa. As escritas também exigem origem confiável. Envie `application/json` em criação, edição e reordenação. As respostas administrativas usam `Cache-Control: no-store`.

| Método e caminho | Operação |
| --- | --- |
| `GET` e `PATCH /profile` | Consultar e editar o perfil profissional. |
| `GET` e `PATCH /site` | Consultar e editar os textos e o SEO. |
| `GET` e `POST /social-links` | Listar todos os links e criar um link. |
| `GET`, `PATCH` e `DELETE /social-links/:id` | Consultar, editar e excluir um link. |
| `PATCH /social-links/reorder` | Reordenar links sociais em transação. |
| `GET` e `POST /services` | Listar todos os serviços e criar um serviço. |
| `GET`, `PATCH` e `DELETE /services/:id` | Consultar, editar e excluir um serviço. |
| `PATCH /services/reorder` | Reordenar serviços em transação. |

Um `PATCH` precisa de pelo menos um campo editável. Campos omitidos são preservados. Em perfil e site, `null` limpa os textos e contatos opcionais. Para limpar a disponibilidade, envie `UNSPECIFIED`. Criação de serviço ou link retorna `201`. Exclusão e reordenação retornam `204`. O lote de reordenação usa `{ "items": [{ "id": "...", "sortOrder": 0 }] }`, aceita até 100 IDs distintos e reverte integralmente quando um deles é inválido ou inexistente.

| Recurso | Campos editáveis |
| --- | --- |
| Perfil | `displayName`, `professionalTitle`, `shortBio`, `biography`, `location`, `publicEmail`, `publicPhone`, `whatsapp`, `availability` e `availabilityMessage`. |
| Site | `siteName`, `siteDescription`, `heroTitle`, `heroSubtitle`, `heroEyebrow`, `aboutTitle`, `projectsTitle`, `servicesTitle`, `contactTitle`, `contactDescription`, `footerText`, `seoTitle` e `seoDescription`. |
| Link social | `platform`, `label`, `url`, `isVisible` e `sortOrder`. Plataforma, rótulo e URL são obrigatórios na criação. |
| Serviço | `title`, `description`, `isVisible` e `sortOrder`. O título é obrigatório na criação. A descrição pode ser `null`. |

`availability` aceita `AVAILABLE`, `LIMITED`, `UNAVAILABLE` e `UNSPECIFIED`. O telefone e WhatsApp aceitam formatação brasileira com DDD, parênteses, espaços, hífen e DDI opcional. Os campos preservam a formatação cadastrada. Para gerar um link internacional de WhatsApp, a interface deve usar os dígitos e um DDI informado explicitamente. A biografia aceita até 16.000 caracteres. Os campos de SEO permitem até 180 caracteres no título e 500 na descrição, para que a interface possa orientar sem impor o tamanho do trecho que cada buscador exibe.

Links usam URLs absolutas HTTPS, sem credenciais, e são validados com o analisador de URL do Node.js. A plataforma é um identificador em minúsculas. Além de valores como `instagram`, `linkedin`, `behance` e `other`, novos identificadores podem ser cadastrados. Os links são armazenados sem consultas remotas. Serviços e links administrativos incluem visibilidade, ordem e datas. As representações públicas incluem apenas os campos editoriais e o ID da entrada.

Exemplo de `PATCH /api/v1/admin/profile` com dados de demonstração.

```json
{
  "displayName": "Perfil de demonstração",
  "publicEmail": "contato@example.test",
  "availability": "LIMITED"
}
```

Exemplo de `GET /api/v1/site` com um serviço visível e os demais conteúdos ausentes.

```json
{
  "data": {
    "siteName": null,
    "siteDescription": null,
    "heroTitle": null,
    "heroSubtitle": null,
    "heroEyebrow": null,
    "aboutTitle": null,
    "projectsTitle": null,
    "servicesTitle": null,
    "contactTitle": null,
    "contactDescription": null,
    "footerText": null,
    "seoTitle": null,
    "seoDescription": null,
    "socialLinks": [],
    "services": [
      { "id": "servico-de-exemplo", "title": "Área fictícia", "description": null }
    ]
  }
}
```

Os erros mantêm `error.code`, `error.message` e `error.requestId`. Entre os códigos estão `VALIDATION_ERROR` (400), `AUTHENTICATION_REQUIRED` (401), `UNTRUSTED_ORIGIN` (403), `SOCIAL_LINK_NOT_FOUND` e `SERVICE_NOT_FOUND` (404), `CONCURRENT_CONTENT_CHANGE` (409) e `UNSUPPORTED_MEDIA_TYPE` (415). Os logs registram o evento, o administrador, o recurso ou tamanho do lote e o identificador da requisição HTTP.

### Integração com o frontend e mídia

Renderize conteúdo como texto em React, com preservação de quebras de linha quando necessário. Exiba estados vazios para seções ausentes e use as variantes das capas em `srcset` e `sizes`. Quando os campos de SEO estiverem vazios, o frontend pode usar `siteName`, `siteDescription` ou o nome público do perfil. Use os textos para o título, descrição e dados de Open Graph e sociais conforme a estratégia futura de renderização e hospedagem. A direção artística e a definição de URLs canônicas, sitemap e dados estruturados ficam na etapa de frontend e hospedagem.

Para mídia institucional futura, associe os recursos a uma entidade institucional com regras de visibilidade próprias. Reutilize a interface de armazenamento e o processamento de variantes existente. Mantenha originais privados e sirva variantes por rotas que validem o recurso. O perfil atual funciona com conteúdo exclusivamente textual.

## Auditoria do Effect

Em 14 de dezembro de 2026, `npm audit` e `npm audit --omit=dev` retornaram três entradas de severidade alta para o mesmo aviso. `npm explain effect` confirmou a cadeia instalada `prisma@7.10.1 → @prisma/config@7.10.1 → effect@3.20.0`. O CLI é declarado como dependência de desenvolvimento e aparece na árvore filtrada de produção por ser peer opcional de `@prisma/client`. O CVE-2026-121707 descreve risco de consumo excessivo de CPU em validação com `Schema.TemplateLiteral` e é corrigido a partir do Effect 3.22.1. [Aviso oficial do Effect](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw)

A leitura do pacote instalado identificou validação da configuração do CLI com `decodeUnknownEither`. A aplicação HTTP usa o cliente gerado e valida entradas com Zod. A sondagem de carregamento do app compilado com uma consulta SQLite não observou `effect` ou `@prisma/config`. Esta análise não identificou um caminho das entradas HTTP para a função afetada. A dependência permanece na árvore e a sondagem cobre os caminhos exercitados. O registro npm aponta `7.10.1` como Prisma 7 estável e o pacote fixa o Effect em `3.20.0`. O Prisma 8 está em release candidate e tem diferenças de CLI. O npm sugere voltar a `prisma@6.12.0`, mudança principal fora do escopo. A resolução ou uma mitigação validada segue como bloqueio de deploy. [Acompanhamento no Prisma](https://github.com/prisma/orm/issues/31125)

O Prisma 7.10.1 é a última versão estável da série 7 publicada na consulta ao npm, com pin exato de Effect 3.20.0 em `@prisma/config`. A atualização em discussão no upstream ainda não foi publicada na série usada. O downgrade para Prisma 6.12.0 proposto pelo npm cruza a versão principal e compromete recursos utilizados pelo projeto. Um override para 3.22.1 sairia da versão declarada pelo consumidor. As versões atuais foram preservadas nesta etapa. [Discussão no Prisma](https://github.com/prisma/orm/issues/31125)

Antes do deploy, confirme a versão publicada pelo Prisma, revise a árvore efetivamente instalada para execução e mantenha CLI, Studio e migrations em processos administrativos isolados. Controle quais arquivos de configuração o CLI pode carregar. Ao adotar uma correção compatível, repita geração, migrations, integridade, índice de capa, testes e as duas auditorias.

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
| `npm run db:seed` | Inicializa categorias e conteúdo institucional neutro, preservando dados existentes. |
| `npm run db:studio` | Abre o Prisma Studio para consultar e editar os dados locais. |
| `npm run admin:create` | Provisiona uma conta administrativa por terminal interativo. |
| `npm run admin:reset-password` | Redefine a senha e revoga as sessões da conta. |
| `npm run media:maintenance` | Relata o estado dos arquivos. Use `-- --apply` para executar as limpezas elegíveis. |
