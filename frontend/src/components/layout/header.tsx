import { useMutation } from '@tanstack/react-query'
import { Bell, GraduationCap, LogOut } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { apiMessage } from '@/lib/api'
import { useNotifications } from '@/lib/workspace'
import { useSession } from '@/providers/session-context'

export function Header() {
  const { user, logout } = useSession()
  const notifications = useNotifications(Boolean(user))
  const signOut = useMutation({ mutationFn: logout })
  const unreadCount = notifications.data?.unreadCount ?? 0

  return (
    <header className="workspace-header">
      <Link to="/" className="flex items-center gap-2.5 text-base font-bold tracking-tight">
        <GraduationCap size={23} aria-hidden="true" />
        Учебный портал
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        {user ? (
          <>
            <Link to="/notifications" className="flex items-center gap-1.5 text-sm font-medium">
              <Bell size={16} aria-hidden="true" /> Уведомления
              {unreadCount > 0 ? (
                <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                  {unreadCount}
                </span>
              ) : null}
            </Link>
            <Link to="/profile" className="text-sm workspace-muted">{user.fullName}</Link>
          </>
        ) : null}
        <ThemeToggle />
        {user ? (
          <Button variant="ghost" size="sm" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
            <LogOut aria-hidden="true" /> {signOut.isPending ? 'Выходим…' : 'Выйти'}
          </Button>
        ) : null}
      </div>
      {user && signOut.isError ? (
        <p className="basis-full text-sm text-destructive" role="alert">
          {apiMessage(signOut.error, 'Не удалось выйти. Проверьте подключение и попробуйте снова.')}
        </p>
      ) : null}
    </header>
  )
}
