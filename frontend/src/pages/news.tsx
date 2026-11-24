import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { apiFetch, apiMessage } from '@/lib/api'
import { formatDate, type NewsItem } from '@/lib/workspace'

export default function NewsPage() {
  const [page, setPage] = useState(1)
  const news = useQuery({
    queryKey: ['news', page],
    queryFn: ({ signal }) => apiFetch<{ items: NewsItem[]; pagination: { totalPages: number } }>(`/news?page=${page}`, { signal }),
  })

  return (
    <section className="space-y-5">
      <h1 className="workspace-title">Новости</h1>
      {news.isPending ? <p role="status">Загружаем новости…</p> : null}
      {news.isError ? (
        <div className="workspace-card space-y-3">
          <p role="alert">{apiMessage(news.error, 'Не удалось загрузить новости.')}</p>
          <Button variant="outline" onClick={() => void news.refetch()}>Повторить</Button>
        </div>
      ) : null}
      {news.data?.items.length === 0 ? <p className="workspace-card workspace-muted">Новости пока не опубликованы.</p> : null}
      <div className="grid gap-4">
        {news.data?.items.map((item) => (
          <article className="workspace-card space-y-2" key={item.id}>
            <time dateTime={item.publishedAt} className="workspace-muted text-sm">{formatDate(item.publishedAt)}</time>
            <h2 className="text-xl font-semibold"><Link className="hover:underline" to={`/news/${item.id}`}>{item.title}</Link></h2>
            {item.excerpt ? <p>{item.excerpt}</p> : null}
          </article>
        ))}
      </div>
      {news.data && news.data.pagination.totalPages > 1 ? (
        <div className="flex items-center gap-3">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Назад</Button>
          <span className="text-sm">{page} из {news.data.pagination.totalPages}</span>
          <Button variant="outline" disabled={page >= news.data.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Далее</Button>
        </div>
      ) : null}
    </section>
  )
}
