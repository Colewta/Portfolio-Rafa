import { ApiHttpError, ApiNetworkError } from '../../services/api/errors'

const messages: Record<string, string> = {
  PROJECT_NOT_FOUND: 'Este projeto não está mais disponível.',
  CATEGORY_NOT_FOUND: 'A categoria selecionada não está mais disponível. Escolha outra categoria.',
  PROJECT_CREATE_ID_CONFLICT: 'Já existe um projeto para este cadastro. Confira o rascunho salvo.',
  PROJECT_SLUG_CONFLICT: 'Já existe um projeto com esse slug. Escolha outro.',
  PROJECT_SLUG_LOCKED: 'Retorne o projeto a rascunho para alterar o slug.',
  INVALID_PROJECT_STATUS_TRANSITION: 'O status do projeto mudou. Confira as ações disponíveis e tente novamente.',
  PROJECT_DELETE_NOT_ALLOWED: 'A exclusão está disponível apenas para rascunhos sem imagens.',
  CONCURRENT_CONTENT_CHANGE: 'O conteúdo mudou em outra operação. Confira os dados atualizados e tente novamente.',
  UNTRUSTED_ORIGIN: 'Abra o painel pelo endereço autorizado e tente novamente.',
  VALIDATION_ERROR: 'Revise os dados informados e tente novamente.',
  AUTHENTICATION_REQUIRED: 'Sua sessão foi encerrada. Entre novamente para continuar.',
}

export function projectErrorMessage(error: unknown, fallback = 'Não foi possível concluir a operação.') {
  if (error instanceof ApiNetworkError) return 'Falha de conexão. Verifique sua internet e tente novamente.'
  if (error instanceof ApiHttpError) {
    if (error.code && Object.hasOwn(messages, error.code)) return messages[error.code]
    if (error.status >= 500) return 'O servidor está indisponível. Tente novamente em instantes.'
  }
  return fallback
}
