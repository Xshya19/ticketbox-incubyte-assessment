/** Parse the §5.4 error envelope into a top message + per-field errors. */
export interface ParsedApiError {
  message: string
  fields: Record<string, string>
}

export function parseApiError(error: unknown): ParsedApiError {
  const fallback = 'Something went wrong. Please try again.'
  if (
    typeof error !== 'object' ||
    error === null ||
    !('response' in error)
  ) {
    return { message: error instanceof Error ? error.message : fallback, fields: {} }
  }
  const data = (error as { response?: { data?: unknown } }).response?.data as
    | { error?: { message?: string; details?: Record<string, unknown> } }
    | undefined
  const envelope = data?.error
  if (!envelope) return { message: fallback, fields: {} }
  const fields: Record<string, string> = {}
  for (const [key, value] of Object.entries(envelope.details ?? {})) {
    if (Array.isArray(value)) fields[key] = value.join(' ')
    else if (typeof value === 'string') fields[key] = value
  }
  return { message: envelope.message ?? fallback, fields }
}
