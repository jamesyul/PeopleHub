import { useAbsenceMutations } from '@/api/queries'
import { useApiError } from '@/lib/useApiError'

/**
 * Uploads files one after another to a request or leave that already exists.
 * Returns one "name: reason" line per file that failed, so the caller can tell the user.
 */
export function useUploadFiles() {
  const { upload } = useAbsenceMutations()
  const { message } = useApiError()
  return async (kind: 'request' | 'loa', id: number, files: File[]): Promise<string[]> => {
    const failures: string[] = []
    for (const file of files) {
      try {
        await upload.mutateAsync({ kind, id, file })
      } catch (err) {
        failures.push(`${file.name}: ${message(err)}`)
      }
    }
    return failures
  }
}
