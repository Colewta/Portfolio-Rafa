# PortfolioArq

Portfólio profissional da Rafaela para projetos de arquitetura, urbanismo e interiores. Foque em corrigir os problemas do código e mantenha as mudanças proporcionais à tarefa.

## Organização

- `Backend/` contém a API REST com Node.js, TypeScript estrito em ESM, Express, Prisma ORM e SQLite. A API usa Zod, Helmet, CORS e Pino. O Vitest e o Supertest cobrem a configuração e o comportamento HTTP.
- `Frontend/` contém React, TypeScript e Vite. O frontend tem direção artística própria, com implementação em uma etapa independente.

## Desenvolvimento da API

- Monte a aplicação Express em `src/app.ts` e deixe a abertura da porta e o encerramento de recursos em `src/server.ts`.
- Use `/api/v1` para rotas públicas, com controllers para HTTP e services para regras de negócio. Centralize a validação de entrada com Zod e use o middleware de erros da API.
- Versione o schema do Prisma e as migrations. Mantenha arquivos do SQLite, o cliente gerado e as configurações locais fora do Git.
- Configure origens explícitas para CORS e valide as variáveis de ambiente na inicialização. Preserve cabeçalhos sensíveis, parâmetros, corpos e detalhes internos de erros fora dos logs e das respostas.
- Quando houver listagem pública de projetos, filtre explicitamente pelo status `PUBLISHED`. Trate autenticação, CRUD, uploads e painel administrativo em suas respectivas etapas, conforme o escopo solicitado.
- Após alterações relevantes no backend, execute `npm run typecheck`, `npm run lint`, `npm test` e `npm run build` a partir de `Backend/`.
