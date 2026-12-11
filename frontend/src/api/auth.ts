import { apiClient } from './client'

export interface AuthUser {
  id: string
  email: string
  full_name: string
  role: string
}

export interface AuthResponse {
  access: string
  refresh: string
  user: AuthUser
}

export async function register(payload: {
  email: string
  full_name: string
  password: string
  password2: string
}): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/register', payload)
  return data
}

export async function login(payload: {
  email: string
  password: string
}): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/login', payload)
  return data
}

export async function refreshAuth(
  refresh: string,
): Promise<{ access: string; refresh?: string }> {
  const { data } = await apiClient.post<{ access: string; refresh?: string }>(
    '/auth/refresh',
    { refresh },
  )
  return data
}

/** Revoke a refresh token server-side (blacklist). Best-effort at logout. */
export async function logout(refresh: string): Promise<void> {
  await apiClient.post('/auth/logout', { refresh })
}
