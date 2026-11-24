import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Download, ExternalLink } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { apiFetch, apiMessage } from '@/lib/api'
import { assignmentPath, formatDate, progressQuery, type CourseDetail, type Material } from '@/lib/workspace'
import { useSession } from '@/providers/session-context'

export default function CourseDetailPage() {
  const id = Number(useParams().courseId)
  const validId = Number.isSafeInteger(id) && id > 0
  const { user } = useSession()
  const course = useQuery({
    queryKey: ['course', id],
    queryFn: ({ signal }) => apiFetch<CourseDetail>(`/courses/${id}`, { signal }),
    enabled: validId,
  })
  const progress = useQuery({ ...progressQuery(id), enabled: validId && user?.role === 'student' })

  if (!validId) return <p role="alert">Курс не найден.</p>
  if (course.isPending) return <p role="status">Загружаем курс…</p>
  if (course.isError) return (
    <div className="workspace-card space-y-3">
      <p role="alert">{apiMessage(course.error, 'Не удалось загрузить курс.')}</p>
      <Button variant="outline" onClick={() => void course.refetch()}>Повторить</Button>
    </div>
  )

  const { title, teacher, description, assignments, materials } = course.data
  return (
    <section className="space-y-6">
      <Link to="/courses" className="flex w-fit items-center gap-2 text-sm workspace-muted hover:underline">
        <ArrowLeft size={16} aria-hidden="true" /> Курсы
      </Link>
      <div className="space-y-2">
        <p className="workspace-muted text-sm">{teacher.fullName}</p>
        <h1 className="workspace-title">{title}</h1>
        {description ? <p className="workspace-muted">{description}</p> : null}
      </div>
      {progress.data ? (
        <div className="workspace-card space-y-2">
          <p className="font-medium">Выполнено {progress.data.completedAssignments} из {progress.data.totalAssignments}</p>
          <progress className="workspace-progress" max={100} value={progress.data.progressPercent} aria-label="Прогресс по курсу" />
        </div>
      ) : null}
      <div className="workspace-dashboard">
        <section className="workspace-card space-y-3">
          <h2 className="text-lg font-semibold">Задания</h2>
          {assignments.length ? (
            <ul className="divide-y divide-[var(--workspace-edge)]">
              {assignments.map((assignment) => (
                <li key={assignment.id} className="py-3">
                  <Link className="font-medium hover:underline" to={assignmentPath(id, assignment.id)}>{assignment.title}</Link>
                  <p className="workspace-muted text-sm">
                    {assignment.status === 'closed' ? 'Закрыто' : assignment.deadline ? `Сдать до ${formatDate(assignment.deadline, true)}` : 'Без срока'}
                  </p>
                </li>
              ))}
            </ul>
          ) : <p className="workspace-muted text-sm">Пока нет заданий.</p>}
        </section>
        <section className="workspace-card space-y-3">
          <h2 className="text-lg font-semibold">Материалы</h2>
          {materials.length ? (
            <ul className="divide-y divide-[var(--workspace-edge)]">
              {materials.map((material) => <MaterialItem key={material.id} material={material} />)}
            </ul>
          ) : <p className="workspace-muted text-sm">Пока нет материалов.</p>}
        </section>
      </div>
    </section>
  )
}

function MaterialItem({ material }: { material: Material }) {
  const href = material.url && /^https?:\/\//i.test(material.url) ? material.url : null
  const download = useMutation({
    mutationFn: () => apiFetch<{ url: string }>(`/files/materials/${material.id}/download`),
    onSuccess: ({ url }) => window.location.assign(url),
  })

  return (
    <li className="space-y-1 py-3">
      <p className="font-medium">{material.title}</p>
      {material.type === 'file' ? (
        <Button type="button" size="sm" variant="outline" onClick={() => download.mutate()} disabled={download.isPending} aria-label={`Скачать «${material.title}»`}>
          <Download aria-hidden="true" /> Скачать
        </Button>
      ) : href ? (
        <a className="flex w-fit items-center gap-2 text-sm text-[var(--workspace-blue)] hover:underline" href={href} target="_blank" rel="noreferrer">
          Открыть ссылку <ExternalLink size={14} aria-hidden="true" />
        </a>
      ) : <p className="workspace-muted text-sm">Ссылка недоступна.</p>}
      {download.isError ? <p role="alert" className="text-sm text-destructive">{apiMessage(download.error, 'Не удалось скачать материал.')}</p> : null}
    </li>
  )
}
