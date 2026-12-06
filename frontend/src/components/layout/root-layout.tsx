import { BookOpen, LayoutDashboard, Newspaper, UserRound } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'

import { SkipNav } from '@/components/ui/skip-nav'
import { Header } from '@/components/layout/header'
import { useSession } from '@/providers/session-context'
import './workspace.css'

const links = [
  { to: '/', label: 'Главная', icon: LayoutDashboard },
  { to: '/courses', label: 'Курсы', icon: BookOpen },
  { to: '/news', label: 'Новости', icon: Newspaper },
  { to: '/profile', label: 'Профиль', icon: UserRound },
]

export function RootLayout() {
  const { user } = useSession()
  return (
    <div className="workspace">
      <SkipNav />
      <Header />
      <div className={user ? 'workspace-grid' : undefined}>
        {user ? (
          <nav className="workspace-nav" aria-label="Основная навигация">
            {links.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === '/'}>
                <Icon size={17} aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>
        ) : null}
        <main id="main-content" className="workspace-main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
