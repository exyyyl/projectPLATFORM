import { useQuery } from '@tanstack/react-query'
import { ArrowRight, BookOpen, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { apiMessage } from '@/lib/api'
import { coursesQuery } from '@/lib/workspace'

export default function CoursesPage() {
  const [search, setSearch] = useState('')
  const courses = useQuery(coursesQuery)
  const term = search.trim().toLocaleLowerCase('ru')
  const list = courses.data?.filter((course) => course.title.toLocaleLowerCase('ru').includes(term))

  return (
    <section className="space-y-5">
      <h1 className="workspace-title">Курсы</h1>
      <label className="relative block max-w-md">
        <Search size={16} className="pointer-events-none absolute left-3 top-3 workspace-muted" aria-hidden="true" />
        <Input className="pl-9" type="search" aria-label="Найти курс" placeholder="Найти курс" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {courses.isPending ? <p role="status">Загружаем курсы…</p> : null}
      {courses.isError ? (
        <div className="workspace-card space-y-3">
          <p role="alert">{apiMessage(courses.error, 'Не удалось загрузить курсы.')}</p>
          <Button variant="outline" onClick={() => void courses.refetch()}>Повторить</Button>
        </div>
      ) : null}
      {list?.length === 0 ? <p className="workspace-card workspace-muted">{term ? 'По этому запросу ничего не найдено.' : 'Доступных курсов пока нет.'}</p> : null}
      <div className="grid gap-4 xl:grid-cols-2">
        {list?.map((course) => (
          <article key={course.id} className="workspace-card grid content-start gap-3">
            <p className="flex items-center gap-2 text-sm workspace-muted">
              <BookOpen size={16} aria-hidden="true" /> {course.discipline.name}{course.academicYear ? ` · ${course.academicYear}` : ''}
            </p>
            <h2 className="text-lg font-semibold"><Link className="hover:underline" to={`/courses/${course.id}`}>{course.title}</Link></h2>
            <p className="workspace-muted text-sm">{course.teacher.fullName}</p>
            {course.description ? <p className="text-sm">{course.description}</p> : null}
            <Link to={`/courses/${course.id}`} aria-label={`Открыть курс «${course.title}»`} className="flex w-fit items-center gap-2 text-sm font-medium text-[var(--workspace-blue)] hover:underline">
              Открыть курс <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </article>
        ))}
      </div>
    </section>
  )
}
