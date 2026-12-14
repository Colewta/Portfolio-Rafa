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
- Compartilhe o filtro de projetos públicos em consultas, destaques e contagens. Use `PUBLISHED` como critério de visibilidade e trate `publishedAt` como metadado enquanto a API seguir sem agendamento.
- Selecione campos públicos explicitamente com Prisma. Preserve os envelopes `data`, `data` com `pagination` nas listagens paginadas e `error` com `requestId`. Ordene as listagens e as galerias com desempate determinístico.
- Use SQLite temporário com as migrations do projeto para cobrir consultas Prisma em testes de integração. Mantenha dados fictícios fora do banco de desenvolvimento.
- A autenticação administrativa usa Argon2id para senhas e sessões opacas persistidas com hash de token. Use o CLI interativo para provisionar e redefinir senhas. Revogue todas as sessões ao redefinir senha e preserve a verificação de conta ativa.
- Aplique autenticação, autorização, proteção contra CSRF e validação de entrada a todas as futuras rotas administrativas de escrita. Use `requireAdmin` para a conta ativa e `requireTrustedOrigin` para a origem da escrita. Revogue as sessões na mesma transação quando implementar desativação de conta.
- Preserve os serializadores de logs que omitem cookies, senhas, tokens, hashes e conteúdo de requisições. Mantenha o cookie HttpOnly e Secure em produção.
- Antes da produção, revise TLS, MFA, proxy reverso, origens confiáveis, armazenamento persistente, backups e configurações de segurança.
- Separe as consultas públicas, restritas a projetos `PUBLISHED`, das consultas administrativas, que incluem todos os status. Exija sessão administrativa ativa nas leituras e escritas sob `/api/v1/admin`.
- Crie projetos como `DRAFT`. Use as rotas de publicação, despublicação e arquivamento para alterar status e `publishedAt`. Permita trocar o slug de projeto em rascunho e preserve a estabilidade das URLs públicas nas demais operações.
- Preserve o índice único parcial de capa e a integridade dos vínculos ao preparar migrations. Aceite exclusão de projetos em rascunho sem imagens e de categorias sem projetos. Use as rotas de imagens para gerenciamento da galeria e dos arquivos.
- Autentique e valide CSRF e projeto antes de aceitar multipart. Use limites de bytes, campos, arquivos, pixels e concorrência. Valide assinatura e conteúdo; grave chaves geradas no servidor em armazenamento privado, sem usar o nome enviado.
- Sirva variantes públicas somente para projetos publicados e verifique o status antes de responder a requisições condicionais. Mantenha originais administrativos, variantes sem metadados sensíveis e as referências legadas sem downloads remotos.
- Prepare os arquivos antes de registrar o lote no SQLite e compense falhas. Retire a autorização de leitura antes da exclusão física, preserve as pendências de limpeza e use manutenção com dry-run por padrão e proteção de uploads ativos. Preserve as migrations e o índice parcial de capa.
- Mantenha o perfil profissional separado de `AdminUser`. Exponha contatos apenas quando cadastrados para publicação e preserve a filtragem de serviços e links ocultos.
- Preserve os singletons do perfil e das configurações do site por chave fixa e `CHECK` na migration. Use texto simples para conteúdo institucional, sem HTML executável, JavaScript ou CSS. Mantenha a direção artística no frontend e use apenas dados neutros ou explicitamente fornecidos.
- Após alterações relevantes no backend, execute `npm run typecheck`, `npm run lint`, `npm test` e `npm run build` a partir de `Backend/`.


## Desenvolvimento do frontend

- Mantenha identidades visuais independentes para o portfólio público e o painel administrativo. A direção artística pública depende das referências visuais da profissional.
- Use TypeScript estrito, CSS Modules e tokens locais do painel. Carregue os módulos administrativos sob demanda e preserve navegação por teclado, foco visível e movimento reduzido.
- Use a sessão do backend via cookie HttpOnly e confirme o acesso com `GET /api/v1/auth/me`. Preserve CORS, CSRF e a origem do navegador. Tokens devem permanecer fora do armazenamento acessível a JavaScript.
- Respeite os contratos HTTP existentes em todas as operações administrativas. Altere o backend somente com necessidade demonstrada.
- Use chaves com prefixo `['admin']` para dados privados. Cancele consultas e remova os dados privados do cache ao terminar a sessão ou trocar de conta. Não persista esse cache.
- Use contas fictícias e SQLite temporário ao testar a integração. Execute typecheck, lint, testes e build para mudanças relevantes no frontend.

- Paginar, filtrar e ordenar projetos administrativos na API. Use IDs internos na edição e slugs de categoria nos filtros. Persista somente a preferência entre galeria e tabela.
- Envie somente campos editáveis alterados no PATCH. Use `null` para limpar valores opcionais. Use as rotas de transição de status e de reordenação transacional.
- Revalide a sessão após HTTP 401 e descarte resultados de escritas de uma sessão encerrada. Use variantes administrativas para as capas gerenciadas.
- Implemente o gerenciamento de galerias e imagens e o CRUD visual de categorias em etapas separadas.

- Sirva miniaturas e visualizações gerenciadas pelas variantes administrativas autenticadas. Use o original apenas para download explícito.
- Revogue URLs de prévias locais ao remover, confirmar ou descartar arquivos. Mantenha os arquivos binários e objetos `File` fora do cache remoto e do armazenamento persistente do navegador.
- Envie lotes multipart sequenciais. A transferência concluída antecede o processamento confirmado, e cada lote tem atomicidade própria.
- Evite retries automáticos de upload. Consulte a galeria após cancelamento ou resultado incerto e exija conferência explícita antes de liberar reenvio.
- Defina e remova a capa pelos endpoints específicos. Proteja a reordenação com confirmação de salvamento e releitura das prioridades e IDs.

- Permita excluir somente categorias sem projetos associados. Considere rascunhos, publicados e arquivados na contagem de integridade e trate o conflito se os vínculos mudarem.
- Compartilhe a consulta administrativa de categorias com os formulários e filtros de projetos. Atualize as consultas dependentes quando os dados das categorias mudarem.
- Persista a ordem de categorias pelo endpoint transacional. Confirme a sequência retornada pela API e use o slug para o desempate de prioridades.
- Abra os projetos associados pela listagem administrativa existente com o filtro `category` pelo slug atual.
