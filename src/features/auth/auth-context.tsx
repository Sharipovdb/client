import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

import { acquireMicrosoftAccessToken } from './microsoft-sign-in'
import { apiClient } from '@/lib/api-client'
import type { ApiResponse } from '@/lib/api-client'
import { ensureSucceeded } from '@/lib/api-response'
// import { resolveAppRole } from '@/lib/app-types'
import type { AuthSession, AppRole } from '@/lib/app-types'
import {
  clearAuth,
  getStoredSession,
  setAuthTokens,
  setStoredSession,
} from '@/lib/auth-tokens'
import type { AuthTokens } from '@/lib/auth-tokens'
import { useQueryClient } from '@tanstack/react-query'

interface LoginPayload {
  login: string
  password: string
}

interface AuthContextValue {
  session: AuthSession | null
  isAuthenticated: boolean
  login: (payload: LoginPayload) => Promise<boolean>
  // Resolves to false when the Microsoft window is closed, throws when sign-in is refused.
  loginWithMicrosoft: () => Promise<boolean>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

// Shape of GET /api/User/GetMe's `data` — note the backend's own casing (`firstname`,
// not `firstName`; see UserDto.cs).
interface CurrentUserResponse {
  id: number
  email: string
  userName: string
  fullname: string
  phoneNumber: string
  telegramId: string
  roles: AppRole[]
}

const MICROSOFT_SIGN_IN_FAILED = 'Could not sign in with Microsoft.'

// Shared by every way of signing in: stores the CrewMove tokens and loads who signed in.
// A user without roles cannot use the app, so their tokens are dropped again.
async function openSession(tokens: AuthTokens): Promise<AuthSession | null> {
  setAuthTokens(tokens)

  const meResponse =
    await apiClient.get<ApiResponse<CurrentUserResponse>>('/api/User/GetMe')
  const user = meResponse.data.data
  const roles = user?.roles

  const formattedRoles = [...new Set(roles)]

  // const role = user ? resolveAppRole(user.roles) : null

  if (!user || formattedRoles.length === 0) {
    clearAuth()
    return null
  }

  return {
    id: user.id,
    userName: user.userName,
    fullname: user.fullname,
    email: user.email,
    phoneNumber: user.phoneNumber,
    telegramId: user.telegramId,
    roles: formattedRoles,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // getStoredSession() returns null unless matching tokens also exist, so a stale
  // session never boots the app into a doomed "authenticated" state.
  const [session, setSession] = useState<AuthSession | null>(() =>
    getStoredSession(),
  )

  const queryClient = useQueryClient()

  useEffect(() => {
    if (session) {
      setStoredSession(session)
    }
    // Clearing is handled centrally by clearAuth() (logout + refresh failure), so a
    // null session here just means "nothing to persist".
  }, [session])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isAuthenticated: session !== null,
      login: async ({ login, password }) => {
        try {
          const loginResponse = await apiClient.post<ApiResponse<AuthTokens>>(
            '/api/Auth/login',
            { userName: login, password },
          )

          if (!loginResponse.data.isSuccess || !loginResponse.data.data) {
            return false
          }

          const opened = await openSession(loginResponse.data.data)

          if (!opened) {
            return false
          }

          setSession(opened)

          return true
        } catch {
          clearAuth()
          return false
        }
      },
      loginWithMicrosoft: async () => {
        const accessToken = await acquireMicrosoftAccessToken()

        if (accessToken === null) {
          return false
        }

        try {
          const response = await apiClient.post<ApiResponse<AuthTokens>>(
            '/api/Auth/MicrosoftLogin',
            { accessToken },
          )

          ensureSucceeded(response.data, MICROSOFT_SIGN_IN_FAILED)

          const opened = response.data.data
            ? await openSession(response.data.data)
            : null

          if (!opened) {
            throw new Error(MICROSOFT_SIGN_IN_FAILED)
          }

          setSession(opened)

          return true
        } catch (error) {
          clearAuth()
          throw error
        }
      },
      logout: () => {
        clearAuth()
        setSession(null)
        queryClient.clear()
      },
    }),
    [session],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider')
  }

  return context
}
