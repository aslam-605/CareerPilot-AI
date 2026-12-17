import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import AuthContext from './authContext.js'
import {
  getCurrentUser,
  login as requestLogin,
  logout as requestLogout,
  register as requestRegistration,
} from '../services/auth.js'
import {
  AUTH_SESSION_EXPIRED_EVENT,
  clearAuthTokens,
  getRefreshToken,
} from '../services/authStorage.js'

export function AuthProvider({ children }) {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true

    function handleExpiredSession() {
      clearAuthTokens()
      if (active) {
        setUser(null)
        setIsLoading(false)
      }

      const currentPath = window.location.pathname
      if (currentPath !== '/login' && currentPath !== '/register') {
        navigate('/login', {
          replace: true,
          state: { notice: 'Your session expired. Please sign in again.' },
        })
      }
    }

    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleExpiredSession)

    async function initializeSession() {
      if (!getRefreshToken()) {
        if (active) {
          setIsLoading(false)
        }
        return
      }

      try {
        const currentUser = await getCurrentUser()
        if (active) {
          setUser(currentUser)
        }
      } catch {
        clearAuthTokens()
        if (active) {
          setUser(null)
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void initializeSession()

    return () => {
      active = false
      window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, handleExpiredSession)
    }
  }, [navigate])

  async function login(credentials) {
    const authenticatedUser = await requestLogin(credentials)
    setUser(authenticatedUser)
    return authenticatedUser
  }

  async function register(credentials) {
    const createdUser = await requestRegistration(credentials)
    setUser(createdUser)
    return createdUser
  }

  async function logout() {
    try {
      await requestLogout()
    } finally {
      clearAuthTokens()
      setUser(null)
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
