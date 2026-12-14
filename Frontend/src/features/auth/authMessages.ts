import { ApiHttpError, ApiNetworkError } from '../../services/api/errors'

export function authErrorMessage(error: unknown, action: 'login' | 'logout' | 'session') {
  if (error instanceof ApiNetworkError) return 'Falha de conexão. Verifique sua internet e tente novamente.'
  if (error instanceof ApiHttpError) {
    if (action === 'login' && error.status === 401) return 'E-mail ou senha inválidos.'
    if (error.status === 429) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
    if (error.code === 'UNTRUSTED_ORIGIN') return 'Abra o painel pelo endereço autorizado e tente novamente.'
    if (error.status >= 500) return 'O servidor está indisponível. Tente novamente em instantes.'
    if (error.status === 400 || error.status === 422) return 'Revise os dados informados e tente novamente.'
  }

  if (action === 'login') return 'Não foi possível confirmar sua sessão. Tente novamente.'
  if (action === 'logout') return 'Não foi possível confirmar o encerramento da sessão. Tente novamente.'
  return 'Não foi possível verificar sua sessão. Tente novamente.'
}
