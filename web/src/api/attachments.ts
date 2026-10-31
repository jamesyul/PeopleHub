import { ApiError } from './client'
import { clearToken, getToken } from '@/lib/auth/token'

/**
 * Downloads a protected file with the bearer token (a plain link would be anonymous) and returns it as a
 * blob URL. The caller shows it or saves it, then calls URL.revokeObjectURL.
 */
async function fetchBlob(path: string): Promise<{ url: string; blob: Blob }> {
  let res: Response
  try {
    res = await globalThis.fetch(path, {
      headers: { Authorization: `Bearer ${getToken() ?? ''}` },
    })
  } catch {
    throw new ApiError(0, 'network.unreachable')
  }
  if (!res.ok) {
    if (res.status === 401 && getToken()) clearToken() // expired or revoked: back to login
    let code = `http.${res.status}`
    try {
      code = ((await res.json()) as { code?: string }).code ?? code
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, code)
  }
  const blob = await res.blob()
  return { url: URL.createObjectURL(blob), blob }
}

export const fetchAttachment = (id: number) => fetchBlob(`/api/v1/attachments/${id}`)

/** Payslip PDF in the chosen language (the API renders it on demand). */
export const fetchPayslip = (id: number, lang: 'en' | 'es', download: boolean) =>
  fetchBlob(`/api/v1/payslips/${id}/pdf?download=${download}&lang=${lang}`)
