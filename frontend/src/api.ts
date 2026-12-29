type ValidationError = { loc: (string | number)[]; msg: string }

export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api' + path, {
    signal,
    ...(body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    const detail: string | ValidationError[] | undefined = payload?.detail
    if (Array.isArray(detail)) {
      throw new Error(detail.map(({ loc, msg }) => {
        const field = loc.slice(1).join(' · ')
        return field ? field + ' — ' + msg : msg.replace(/^Value error, /, '')
      }).join(' '))
    }
    throw new Error(detail ?? `Server returned HTTP ${response.status}.`)
  }
  return response.json()
}
