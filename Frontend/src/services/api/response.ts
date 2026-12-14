import { ApiHttpError, ApiProtocolError } from './errors'

function readErrorEnvelope(payload: unknown) {
  if (typeof payload !== 'object' || payload === null || !('error' in payload)) return {}
  const detail = payload.error
  if (typeof detail !== 'object' || detail === null) return {}

  return {
    code: 'code' in detail && typeof detail.code === 'string' ? detail.code : undefined,
    message: 'message' in detail && typeof detail.message === 'string' ? detail.message : undefined,
    requestId: 'requestId' in detail && typeof detail.requestId === 'string' ? detail.requestId : undefined,
  }
}

export function decodeApiResponse(
  status: number,
  content: string,
  contentType: string | null,
  requestId: string | null,
): unknown {
  if (status === 204) return undefined
  const ok = status >= 200 && status < 300
  const isJson = /(?:\/|\+)json(?:\s*;|$)/i.test(contentType ?? '')
  let payload: unknown
  if (isJson && content) {
    try {
      payload = JSON.parse(content)
    } catch {
      if (ok) throw new ApiProtocolError()
    }
  }

  if (!ok) {
    const details = readErrorEnvelope(payload)
    throw new ApiHttpError(status, { ...details, requestId: details.requestId ?? requestId ?? undefined })
  }
  if (!content) return undefined
  if (!isJson) throw new ApiProtocolError()
  return payload
}
