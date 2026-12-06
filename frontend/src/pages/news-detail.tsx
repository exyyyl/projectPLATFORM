import { useQuery } from '@tanstack/react-query'
import Markdown from 'react-markdown'
import { Link, useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { apiFetch, apiMessage } from '@/lib/api'
import { formatDate, type NewsItem } from '@/lib/workspace'

export default function NewsDetailPage() {
  const id = Number(useParams().newsId)
  const validId = Number.isSafeInteger(id) && id > 0
  const news = useQuery({
    queryKey: ['news-item', id],
    queryFn: ({ signal }) => apiFetch<NewsItem & { bodyMarkdown: string }>(`/news/${id}`, { signal }),
    enabled: validId,
  })
  if (!validId) return <p role="alert">Новость не найдена.</p>
  if (news.isPending) return <p role="status">Загружаем новость…</p>
  if (news.isError) return (
    <div className="workspace-card space-y-3">
      <p role="alert">{apiMessage(news.error, 'Не удалось загрузить новость.')}</p>
      <Button variant="outline" onClick={() => void news.refetch()}>Повторить</Button>
    </div>
  )

  return (
    <article className="max-w-3xl space-y-5">
      <Link to="/news" className="text-sm workspace-muted hover:underline">Все новости</Link>
      <h1 className="workspace-title">{news.data.title}</h1>
      <p className="workspace-muted text-sm">{formatDate(news.data.publishedAt)} · {news.data.author.fullName}</p>
      <div className="workspace-card workspace-markdown">
        <Markdown skipHtml disallowedElements={['img']}>{news.data.bodyMarkdown}</Markdown>
      </div>
    </article>
  )
}
