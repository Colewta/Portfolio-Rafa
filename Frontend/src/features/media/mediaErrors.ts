import { ApiHttpError, ApiNetworkError, ApiProtocolError } from '../../services/api/errors'

const messages: Record<string, string> = {
  PROJECT_NOT_FOUND: 'Este projeto não está mais disponível.',
  IMAGE_NOT_FOUND: 'A imagem não pertence mais a esta galeria.',
  AUTHENTICATION_REQUIRED: 'Sua sessão foi encerrada. Entre novamente para conferir a galeria.',
  UNTRUSTED_ORIGIN: 'Abra o painel pelo endereço autorizado para enviar alterações.',
  VALIDATION_ERROR: 'Revise os campos e tente novamente.',
  IMAGE_METADATA_MISMATCH: 'Confira os metadados de cada arquivo do lote.',
  IMAGE_FILE_TOO_LARGE: 'Um arquivo excedeu o limite de tamanho aceito pelo servidor.',
  IMAGE_BATCH_TOO_LARGE: 'O lote excedeu o limite de tamanho aceito pelo servidor.',
  IMAGE_FILE_COUNT_LIMIT: 'O lote tinha mais arquivos do que o servidor aceita.',
  IMAGE_FORMAT_NOT_ALLOWED: 'O servidor aceita JPEG, PNG e WebP estáticos com o tipo correto.',
  ANIMATED_IMAGE_NOT_ALLOWED: 'Imagens animadas ou com múltiplos quadros não são aceitas.',
  IMAGE_CORRUPT: 'O servidor não conseguiu ler uma das imagens. Substitua o arquivo inválido.',
  IMAGE_PIXEL_LIMIT: 'Uma imagem excedeu o limite de pixels ou dimensões do servidor.',
  IMAGE_UPLOAD_LIMIT: 'Limite de envios atingido. Aguarde e tente novamente.',
  IMAGE_PROCESSING_BUSY: 'O processamento está ocupado. Aguarde e tente novamente.',
  MEDIA_STORAGE_FULL: 'O armazenamento de mídia está sem espaço disponível.',
  IMAGE_PROCESSING_ERROR: 'O servidor encontrou um problema ao processar o lote.',
  MEDIA_STORAGE_ERROR: 'O servidor encontrou um problema no armazenamento da mídia.',
  IMAGE_COVER_CONFLICT: 'A capa foi alterada em outra operação. Confira a galeria e tente novamente.',
  IMAGE_UPLOAD_ID_CONFLICT: 'Uma das imagens já está registrada. Confira a galeria antes de continuar.',
  IMAGE_SORT_ORDER_LIMIT: 'Salve uma nova ordem para liberar espaço na sequência da galeria.',
  CONCURRENT_CONTENT_CHANGE: 'A galeria foi alterada em outra operação. Confira as imagens atualizadas.',
}

export function mediaErrorMessage(error: unknown, fallback = 'Não foi possível concluir a operação.') {
  if (error instanceof ApiHttpError) {
    if (error.code && Object.hasOwn(messages, error.code)) return messages[error.code]
    if (error.status >= 500) return 'O servidor de mídia está indisponível.'
  }
  if (error instanceof ApiNetworkError) return 'A conexão foi interrompida ou o servidor demorou para responder.'
  if (error instanceof ApiProtocolError) return 'O servidor retornou uma resposta que não pôde ser confirmada.'
  return fallback
}

export function uncertainUpload(error: unknown) {
  return !(error instanceof ApiHttpError) || error.status === 408 || error.code === 'IMAGE_UPLOAD_ID_CONFLICT' || (error.status >= 500 && error.code !== 'MEDIA_STORAGE_FULL')
}
