import { ApiHttpError, ApiNetworkError } from '../../services/api/errors'

export class OrderChanged extends Error {}
export class OrderUnconfirmed extends Error {}

const messages: Record<string, string> = {
  VALIDATION_ERROR: 'Revise os campos informados e tente novamente.',
  AUTHENTICATION_REQUIRED: 'A sessão foi encerrada. Entre novamente para continuar.',
  UNTRUSTED_ORIGIN: 'Abra o painel pelo endereço autorizado e tente novamente.',
  SERVICE_NOT_FOUND: 'Este serviço não está mais disponível.',
  SOCIAL_LINK_NOT_FOUND: 'Este link não está mais disponível.',
  CONCURRENT_CONTENT_CHANGE: 'O conteúdo mudou em outra operação. Confira os dados atualizados.',
}
export function institutionalError(error: unknown, fallback = 'Não foi possível concluir a operação.') {
  if (error instanceof OrderChanged) return 'A lista mudou em outra sessão. Restaure a ordem do servidor antes de continuar.'
  if (error instanceof OrderUnconfirmed) return 'A ordem foi enviada. Consulte a lista para confirmar a sequência antes de reenviar.'
  if (error instanceof ApiNetworkError) return 'Falha de conexão. Verifique sua internet e tente novamente.'
  if (error instanceof ApiHttpError) {
    if (error.code && Object.hasOwn(messages, error.code)) return messages[error.code]
    if (error.status >= 500) return 'O servidor está indisponível. Tente novamente em instantes.'
  }
  return fallback
}
