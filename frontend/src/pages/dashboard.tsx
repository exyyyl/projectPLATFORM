import { useQueries, useQuery } from '@tanstack/react-query'
import { ArrowRight, BookOpen, CalendarDays, FileText } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { apiFetch } from '@/lib/api'
import { assignmentPath, coursesQuery, formatDate, gradeText, progressQuery, useNotifications } from '@/lib/workspace'
import { roleNames, useSession } from '@/providers/session-context'

export function DashboardPage() {
  const { user } = useSession()

  if (user?.role !== 'student') {
    return (
      <section className="space-y-5">
        {user ? <p className="workspace-muted text-sm">{roleNames[user.role]}</p> : null}
        <h1 className="workspace-title">Учебный кабинет</h1>
        <Button asChild><Link to="/courses">Открыть курсы <ArrowRight aria-hidden="true" /></Link></Button>
      </section>
    )
  }

  return <StudentDashboard name={user.fullName} />
}

function StudentDashboard({ name }: { name: string }) {
  const [openedAt] = useState(() => Date.now())
  const courses = useQuery(coursesQuery)
  const notifications = useNotifications()
  const overview = useQuery({
    queryKey: ['academic-overview'],
    queryFn: ({ signal }) => apiFetch<{ groups: { id: number; name: string }[] }>('/academic/overview', { signal }),
  })
  const progress = useQueries({ queries: (courses.data ?? []).map((course) => progressQuery(course.id)) })
  const assignments = progress.flatMap(({ data }) =>
    data?.assignments.map((item) => ({ ...item, course: data.course })) ?? [],
  )
  const next = assignments
    .flatMap((item) => {
      if (item.assignmentStatus !== 'published' || item.progressStatus !== 'not_submitted' || !item.deadline) return []
      const due = Date.parse(item.deadline)
      return due >= openedAt ? [{ ...item, due }] : []
    })
    .toSorted((a, b) => a.due - b.due)[0]
  const grade = assignments
    .flatMap((item) => item.latestSubmission?.grade ? [{ item, grade: item.latestSubmission.grade }] : [])
    .toSorted((a, b) => Date.parse(b.grade.gradedAt) - Date.parse(a.grade.gradedAt))[0]
  const material = notifications.data?.items.find((item) => item.type === 'material_published')
  const progressPending = courses.isPending || progress.some((entry) => entry.isPending)
  const progressError = courses.isError || progress.some((entry) => entry.isError)
  const groups = overview.data?.groups.map((group) => group.name).join(', ')

  return (
    <section className="space-y-6" aria-labelledby="workspace-title">
      <div className="space-y-1.5">
        <p className="workspace-muted text-sm">{groups || name}</p>
        <h1 className="workspace-title" id="workspace-title">Моя учёба</h1>
      </div>
      <div className="workspace-dashboard">
        <div className="grid min-w-0 gap-5">
          <section className="workspace-focus space-y-3" aria-labelledby="next-title">
            <p className="flex items-center gap-2 text-sm font-semibold text-[var(--workspace-blue)]">
              <CalendarDays size={17} aria-hidden="true" />
              {next?.deadline ? <>Сдать до <time dateTime={next.deadline}>{formatDate(next.deadline, true)}</time></> : 'Ближайшее задание'}
            </p>
            <h2 id="next-title" className="text-[1.65rem] leading-tight font-semibold tracking-tight">
              {next?.title ?? (progressPending ? 'Загружаем задания…' : progressError ? 'Сроки пока недоступны' : 'Ближайших дедлайнов нет')}
            </h2>
            {next ? (
              <>
                <p className="workspace-muted text-sm">{next.course.title}</p>
                <Button asChild><Link to={assignmentPath(next.course.id, next.assignmentId)}>Открыть задание <ArrowRight aria-hidden="true" /></Link></Button>
              </>
            ) : <p className="workspace-muted text-sm">Все доступные задания находятся в своих курсах.</p>}
          </section>
          <section className="grid gap-3" aria-labelledby="courses-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="courses-heading" className="text-xl font-semibold tracking-tight">Мои курсы</h2>
              <Link className="text-sm font-medium text-[var(--workspace-blue)] hover:underline" to="/courses">Все курсы</Link>
            </div>
            {courses.isPending ? <p role="status">Загружаем курсы…</p> : null}
            {courses.isError ? (
              <div className="workspace-card space-y-3">
                <p role="alert">Не удалось загрузить курсы.</p>
                <Button variant="outline" onClick={() => void courses.refetch()}>Повторить</Button>
              </div>
            ) : null}
            {courses.data?.length === 0 ? <p className="workspace-card workspace-muted">Вам пока не назначены курсы.</p> : null}
            {courses.data?.map((course, index) => {
              const report = progress[index]
              return (
                <article className="workspace-card grid gap-2" key={course.id}>
                  <Link className="flex items-center gap-2 font-semibold hover:underline" to={`/courses/${course.id}`}>
                    <BookOpen size={17} className="shrink-0 text-[var(--workspace-blue)]" aria-hidden="true" />
                    {course.title}
                  </Link>
                  {report?.data ? (
                    <>
                      <progress className="workspace-progress" value={report.data.progressPercent} max={100} aria-label={`Прогресс по курсу «${course.title}»`} />
                      <p className="workspace-muted text-sm">Выполнено {report.data.completedAssignments} из {report.data.totalAssignments}</p>
                    </>
                  ) : <p className="workspace-muted text-sm">{report?.isError ? 'Прогресс недоступен' : 'Загружаем прогресс…'}</p>}
                </article>
              )
            })}
          </section>
        </div>
        <aside className="grid gap-4" aria-label="Последние события">
          <section className="workspace-card space-y-2">
            <h2 className="text-lg font-semibold">Результаты</h2>
            {grade ? (
              <Link to={assignmentPath(grade.item.course.id, grade.item.assignmentId)} className="block space-y-1 hover:underline">
                <p className="text-2xl font-semibold">{gradeText(grade.grade, grade.item.maxScore)}</p>
                <p className="workspace-muted text-sm">{grade.item.course.title} · {grade.item.title}</p>
              </Link>
            ) : <p className="workspace-muted text-sm">{progressPending ? 'Загружаем…' : progressError ? 'Результаты пока недоступны.' : 'Оценок пока нет.'}</p>}
          </section>
          <section className="workspace-card space-y-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <FileText size={17} aria-hidden="true" /> Новый материал
            </h2>
            {material ? (
              <>
                <Link to={material.data?.courseId ? `/courses/${material.data.courseId}` : '/notifications'} className="font-medium hover:underline">
                  {material.title ?? 'Материал курса'}
                </Link>
                <p className="workspace-muted text-sm">{material.body}</p>
              </>
            ) : <p className="workspace-muted text-sm">{notifications.isPending ? 'Загружаем…' : notifications.isError ? 'Уведомления пока недоступны.' : 'Новых материалов пока нет.'}</p>}
          </section>
        </aside>
      </div>
    </section>
  )
}
