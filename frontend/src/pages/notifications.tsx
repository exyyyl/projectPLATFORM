import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { apiFetch, apiMessage } from '@/lib/api'
import { assignmentPath, formatDate, notificationsQuery, useNotifications, type Notification } from '@/lib/workspace'

export default function NotificationsPage() {
  const notifications = useNotifications()
  const client = useQueryClient()
  const markRead = useMutation({
    mutationFn: (id: number) => apiFetch(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => client.invalidateQueries({ queryKey: notificationsQuery.queryKey }),
  })

  return (
    <section className="max-w-3xl space-y-5">
      <h1 className="workspace-title">Уведомления</h1>
      {notifications.isPending ? <p role="status">Загружаем уведомления…</p> : null}
      {notifications.isError ? (
        <div className="workspace-card space-y-3">
          <p role="alert">{apiMessage(notifications.error, 'Не удалось загрузить уведомления.')}</p>
          <Button variant="outline" onClick={() => void notifications.refetch()}>Повторить</Button>
        </div>
      ) : null}
      {markRead.isError ? <p role="alert" className="text-destructive">{apiMessage(markRead.error, 'Не удалось отметить уведомление.')}</p> : null}
      {notifications.data?.items.length === 0 ? <p className="workspace-card workspace-muted">Уведомлений пока нет.</p> : null}
      <div className="grid gap-3">
        {notifications.data?.items.map((item) => {
          const href = targetOf(item)
          const title = item.title || 'Уведомление'
          return (
            <article key={item.id} className="workspace-card space-y-2">
              <p className="workspace-muted text-sm">
                <time dateTime={item.createdAt}>{formatDate(item.createdAt, true)}</time>
                {item.isRead ? '' : ' · Новое'}
              </p>
              <h2 className="font-semibold">{href ? <Link to={href} className="hover:underline">{title}</Link> : title}</h2>
              {item.body ? <p className="workspace-muted">{item.body}</p> : null}
              {item.isRead ? null : (
                <Button variant="outline" size="sm" disabled={markRead.isPending} onClick={() => markRead.mutate(item.id)}>
                  Отметить прочитанным
                </Button>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}

function targetOf(item: Notification) {
  const { courseId, assignmentId, newsId } = item.data ?? {}
  if (courseId && assignmentId) return assignmentPath(courseId, assignmentId)
  if (courseId) return `/courses/${courseId}`
  if (newsId) return `/news/${newsId}`
  return null
}
