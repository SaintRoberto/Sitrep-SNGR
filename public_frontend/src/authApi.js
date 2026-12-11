const API_ENV = import.meta.env.VITE_API_ENV || 'local'
const API_LOCAL_URL = import.meta.env.VITE_API_LOCAL_URL || 'http://localhost:5000'
const API_PROD_URL = import.meta.env.VITE_API_PROD_URL || ''

export const AUTH_TOKEN_KEY = 'sitrep_auth_token'
export const API_BASE_URL = API_ENV === 'prod' ? API_PROD_URL : API_LOCAL_URL

export async function authRequest(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {})
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.error || 'No se pudo completar la solicitud')
    error.status = response.status
    throw error
  }
  return data
}


// Las consultas a /api/public llevan el token del usuario conectado: el backend no
// aplica el límite de consultas por minuto (429 "Too many requests") a usuarios
// autenticados. Sin token, todos los que salen por la misma IP comparten el límite.
export function installPublicApiAuth() {
  if (typeof window === 'undefined' || window.fetch.__publicApiAuth) return
  const originalFetch = window.fetch.bind(window)
  const wrappedFetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : ''
    const token = localStorage.getItem(AUTH_TOKEN_KEY)
    if (!token || !url.includes('/api/public')) return originalFetch(input, init)
    const headers = new Headers(init.headers || {})
    if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`)
    return originalFetch(input, { ...init, headers })
  }
  wrappedFetch.__publicApiAuth = true
  window.fetch = wrappedFetch
}
