import { ApiHttpError, ApiNetworkError } from '../../services/api/errors'

export class CategoryOrderConflict extends Error {}
export class CategoryOrderUnconfirmed extends Error {}

const messages: Record<string, string> = {
  CATEGORY_NOT_FOUND: 'Esta categoria não está mais disponível.',
  CATEGORY_SLUG_CONFLICT: 'Já existe uma categoria com esse slug. Escolha outro.',
  CATEGORY_IN_USE: 'A categoria tem projetos associados. Consulte os projetos antes de reorganizá-los.',
  CONCURRENT_CONTENT_CHANGE: 'Os dados mudaram em outra operação. Confira a lista atualizada.',
  AUTHENTICATION_REQUIRED: 'A sessão foi encerrada. Entre novamente para continuar.',
  UNTRUSTED_ORIGIN: 'Abra o painel pelo endereço autorizado e tente novamente.',
  VALIDATION_ERROR: 'Revise os campos e tente novamente.',
}

export function categoryErrorMessage(error: unknown, fallback = 'Não foi possível concluir a operação.') {
  if (error instanceof CategoryOrderConflict) return 'A ordem mudou em outra sessão. Restaure a lista atualizada antes de continuar.'
  if (error instanceof CategoryOrderUnconfirmed) return 'O servidor recebeu a ordem, mas a lista ainda não pôde ser confirmada. Confira a ordem atual antes de reenviar.'
  if (error instanceof ApiNetworkError) return 'Falha de conexão. Verifique sua internet e tente novamente.'
  if (error instanceof ApiHttpError) {
    if (error.code && Object.hasOwn(messages, error.code)) return messages[error.code]
    if (error.status >= 500) return 'O servidor está indisponível. Tente novamente em instantes.'
  }
  return fallback
}
