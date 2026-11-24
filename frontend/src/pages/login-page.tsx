import { LogIn } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import type { FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError, apiMessage } from '@/lib/api'
import { useSession } from '@/providers/session-context'

export default function LoginPage() {
  const { user, login } = useSession()
  const location = useLocation()
  const state = location.state as { from?: unknown } | null
  const from = typeof state?.from === 'string' && /^\/(?!\/|\\)/.test(state.from) ? state.from : '/'
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  if (user) return <Navigate to={from} replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      await login(String(form.get('email')).trim(), String(form.get('password')))
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 403
        ? 'Сессия уже существует. Обновите страницу, чтобы открыть кабинет.'
        : apiMessage(failure, 'Не удалось войти. Проверьте подключение и попробуйте снова.'))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="workspace-card mx-auto mt-8 max-w-md space-y-5" aria-labelledby="login-heading">
      <div className="space-y-2">
        <h1 id="login-heading" className="workspace-title">Вход в кабинет</h1>
        <p className="workspace-muted text-sm">Войдите, чтобы открыть свои курсы и задания.</p>
      </div>
      <form className="grid gap-4" onSubmit={submit}>
        <label className="grid gap-2 text-sm font-medium">
          Электронная почта
          <Input name="email" type="email" autoComplete="username" required maxLength={254} />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Пароль
          <Input name="password" type="password" autoComplete="current-password" required maxLength={72} />
        </label>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" disabled={pending}>
          <LogIn aria-hidden="true" /> {pending ? 'Входим…' : 'Войти'}
        </Button>
      </form>
    </section>
  )
}
