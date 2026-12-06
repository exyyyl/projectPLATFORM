import { createContext, useContext } from 'react'

export type User = {
  id: number
  tenantId: number
  fullName: string
  email: string
  role: 'student' | 'teacher' | 'admin' | 'superadmin'
}

export const roleNames: Record<User['role'], string> = {
  student: 'Студент',
  teacher: 'Преподаватель',
  admin: 'Администратор',
  superadmin: 'Суперадминистратор',
}

export const sessionKey = ['session'] as const

export const SessionContext = createContext<{
  user: User | null
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
} | null>(null)

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('SessionProvider is required')
  return session
}
