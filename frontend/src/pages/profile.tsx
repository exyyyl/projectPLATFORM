import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { apiFetch, apiMessage } from '@/lib/api'
import { roleNames, sessionKey, useSession, type User } from '@/providers/session-context'

export default function ProfilePage() {
  const { user } = useSession()
  const client = useQueryClient()
  const update = useMutation({
    mutationFn: (fullName: string) => apiFetch<User>('/users/me', {
      method: 'PUT',
      body: JSON.stringify({ fullName }),
    }),
    onSuccess: (profile) => { client.setQueryData(sessionKey, profile) },
  })
  if (!user) return null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    update.mutate(String(new FormData(event.currentTarget).get('fullName')).trim())
  }

  return (
    <section className="max-w-2xl space-y-5">
      <h1 className="workspace-title">Профиль</h1>
      <div className="workspace-card space-y-4">
        <p className="workspace-muted text-sm">{roleNames[user.role]} · {user.email}</p>
        <form className="grid gap-3" onSubmit={submit}>
          <label className="grid gap-2 text-sm font-medium">
            Имя
            <Input name="fullName" defaultValue={user.fullName} required minLength={2} maxLength={200} />
          </label>
          <div><Button disabled={update.isPending}>Сохранить имя</Button></div>
          {update.isSuccess ? <p role="status" className="text-sm">Имя сохранено.</p> : null}
          {update.isError ? <p role="alert" className="text-sm text-destructive">{apiMessage(update.error, 'Не удалось сохранить имя.')}</p> : null}
        </form>
      </div>
    </section>
  )
}
