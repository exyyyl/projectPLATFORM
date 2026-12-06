import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { onSessionExpired, restoreSession, signIn, signOut } from '@/lib/api'
import { SessionContext, sessionKey, type User } from './session-context'

const otherQueries = { predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] !== 'session' }

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const session = useQuery({
    queryKey: sessionKey,
    queryFn: restoreSession<User>,
    retry: false,
    staleTime: Infinity,
  })

  useEffect(() => onSessionExpired(() => {
    client.setQueryData(sessionKey, null)
    client.removeQueries(otherQueries)
  }), [client])

  async function login(email: string, password: string) {
    const user = await signIn<User>(email, password)
    client.setQueryData(sessionKey, user)
  }

  async function logout() {
    await signOut()
    client.setQueryData(sessionKey, null)
    client.removeQueries(otherQueries)
  }

  if (session.isPending) return <p className="p-6" role="status">Загружаем кабинет…</p>
  if (session.isError) return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Кабинет недоступен</h1>
      <p role="alert">Не удалось подключиться к серверу. Попробуйте ещё раз.</p>
      <Button onClick={() => void session.refetch()}>Повторить</Button>
    </main>
  )

  return <SessionContext.Provider value={{ user: session.data, login, logout }}>{children}</SessionContext.Provider>
}
