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
- Trate a verificação em `GET /api/v1/auth/me` como passiva. A API verifica conta, revogação e ambos os prazos antes de autorizar. Renove a atividade de forma agregada nas operações administrativas.
- Resolva ou mitigue com evidência o GHSA-7589-6fvf-x4pw antes do deploy. A árvore validada contém `prisma@7.10.1`, `@prisma/config@7.10.1` e `effect@3.20.0`. Preserve migrations, integridade e testes ao atualizar.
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

- Disponibilize conteúdo institucional salvo pela API pública conforme os contratos existentes. Trate serviços e links como públicos somente quando estiverem visíveis.
- Use exclusivamente os contatos profissionais cadastrados para publicação. Mantenha e-mail, nome e demais dados da conta administrativa separados dos dados profissionais públicos.
- Use salvamento explícito e PATCH parcial nos singletons e coleções. Proteja rascunhos locais de refetch e navegação, confira a ordem após escrever e respeite a revisão de sessão nas sincronizações de cache.
- Renderize conteúdo institucional como texto seguro. O painel oferece formulários e prévias editoriais. A identidade visual e a composição das páginas pertencem ao frontend público.
- Use metadados paginados nos indicadores e diferencie ausência de dados de falha de consulta. Reutilize as chaves existentes e derive o checklist dos conteúdos.
- Devolva os botões de salvamento ao estado normal quando a operação terminar. Ignore envios sem mudanças, preserve edições locais e anuncie sucesso confirmado por cerca de quatro segundos.
- Só solicite fechamento pelo backdrop com início e término externos no mesmo ponteiro, sem arraste. Preserve foco, Escape e avisos de descarte.
- Permita preparar informações, imagens, ordem e capa antes do primeiro salvamento de um projeto. Coordene a criação interna em rascunho e publique somente depois de confirmar a galeria e a capa.
- Preserve o rascunho e os arquivos confirmados quando uma etapa falhar. Consulte recursos pelos UUIDs reservados e reenvie apenas operações pendentes, após conferência e ação explícita.
