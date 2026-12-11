# Backend do portfólio da Rafaela

API REST para o portfólio de arquitetura, urbanismo e interiores. A primeira etapa entrega a configuração da aplicação, a modelagem inicial e a verificação de saúde em `/api/v1`.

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
| `FRONTEND_ORIGIN` | Uma ou mais origens HTTP(S) separadas por vírgulas. Padrão `http://localhost:5173` em desenvolvimento e testes. Obrigatória em produção. |
| `LOG_LEVEL` | Padrão `info`. Aceita `fatal`, `error`, `warn`, `info`, `debug`, `trace` e `silent`. |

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

O SQLite garante a unicidade dos slugs e as chaves estrangeiras. Uma categoria com projetos associados tem sua exclusão bloqueada. A exclusão de um projeto remove suas imagens do banco. Os enums do Prisma tipam os valores de status e tipo no cliente e são armazenados como texto no SQLite. A regra de uma única imagem de capa por projeto, a consistência de `publishedAt` e o filtro de projetos publicados pertencem às futuras operações de escrita e consulta.

O Git deve incluir as migrations. O cliente gerado, o SQLite local e as configurações locais de ambiente são ignorados.

## Endpoint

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

## Scripts

| Comando | Ação |
| --- | --- |
| `npm run dev` | Gera o cliente Prisma e inicia o servidor com recarga. |
| `npm run build` | Gera o cliente e compila o backend em `dist/`. |
| `npm start` | Executa o servidor compilado. |
| `npm run lint` | Executa o ESLint. |
| `npm run typecheck` | Gera o cliente e verifica a tipagem dos fontes, testes e arquivos Prisma. |
| `npm test` | Executa a suíte uma vez. |
| `npm run test:watch` | Executa a suíte em modo de observação. |
| `npm run db:generate` | Gera o cliente Prisma. |
| `npm run db:migrate -- --name nome_da_migration` | Cria e aplica uma migration em desenvolvimento. |
| `npm run db:deploy` | Aplica as migrations existentes. |
| `npm run db:seed` | Insere as categorias iniciais. |
| `npm run db:studio` | Abre o Prisma Studio para consultar e editar os dados locais. |
