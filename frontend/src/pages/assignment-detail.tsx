import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Download, Upload } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { apiFetch, apiMessage } from '@/lib/api'
import { formatDate, gradeText, progressQuery, type Assignment, type Submission } from '@/lib/workspace'
import { useSession } from '@/providers/session-context'

export default function AssignmentPage() {
  const params = useParams()
  const courseId = Number(params.courseId)
  const id = Number(params.assignmentId)
  const valid = [courseId, id].every((value) => Number.isSafeInteger(value) && value > 0)
  const assignment = useQuery({
    queryKey: ['assignment', id],
    queryFn: ({ signal }) => apiFetch<Assignment>(`/assignments/${id}`, { signal }),
    enabled: valid,
  })
  const { user } = useSession()
  if (!valid || (assignment.data && assignment.data.courseId !== courseId)) return <p role="alert">Задание не найдено.</p>
  if (assignment.isPending) return <p role="status">Загружаем задание…</p>
  if (assignment.isError) return (
    <div className="workspace-card space-y-3">
      <p role="alert">{apiMessage(assignment.error, 'Не удалось загрузить задание.')}</p>
      <Button variant="outline" onClick={() => void assignment.refetch()}>Повторить</Button>
    </div>
  )
  const item = assignment.data
  return (
    <section className="max-w-3xl space-y-5">
      <Link className="flex w-fit items-center gap-2 text-sm workspace-muted hover:underline" to={`/courses/${courseId}`}>
        <ArrowLeft size={16} aria-hidden="true" /> К курсу
      </Link>
      <div className="space-y-2">
        <p className="workspace-muted text-sm">
          {item.status === 'closed' ? 'Закрыто' : item.deadline ? `Сдать до ${formatDate(item.deadline, true)}` : 'Без срока сдачи'}
        </p>
        <h1 className="workspace-title">{item.title}</h1>
      </div>
      {item.description ? <p className="workspace-card whitespace-pre-wrap">{item.description}</p> : null}
      {user?.role === 'student' ? <StudentWork key={id} assignment={item} /> : null}
    </section>
  )
}

function StudentWork({ assignment }: { assignment: Assignment }) {
  const queryClient = useQueryClient()
  const [validation, setValidation] = useState('')
  const [openedAt] = useState(() => Date.now())
  const key = ['my-submissions', assignment.id]
  const endpoint = `/assignments/${assignment.id}/submissions`
  const attempts = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiFetch<Submission[]>(`${endpoint}/me`, { signal }),
  })
  const submit = useMutation({
    mutationFn: (form: FormData) => apiFetch<Submission>(endpoint, { method: 'POST', body: form }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: progressQuery(assignment.courseId).queryKey }),
      ])
    },
  })

  async function submitWork(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submit.isPending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const files = data.getAll('files').filter((entry): entry is File => entry instanceof File)
    const error = validateFiles(files, assignment)
    setValidation(error)
    if (error) return
    try {
      await submit.mutateAsync(data)
      form.reset()
    } catch {
      // The mutation error is shown next to the form.
    }
  }

  if (attempts.isPending) return <p role="status">Загружаем попытки…</p>
  if (attempts.isError) return (
    <div className="workspace-card space-y-3">
      <p role="alert">Не удалось загрузить попытки.</p>
      <Button variant="outline" onClick={() => void attempts.refetch()}>Повторить</Button>
    </div>
  )

  const remaining = Math.max(0, assignment.maxAttempts - attempts.data.length)
  const pastDeadline = assignment.deadline && openedAt > Date.parse(assignment.deadline)
  const blocked = assignment.status !== 'published' ? 'Сдача работы закрыта.'
    : pastDeadline && !assignment.allowLateSubmissions ? 'Срок сдачи истёк.'
      : remaining === 0 ? 'Все попытки использованы.' : ''

  return (
    <>
      <section className="workspace-card space-y-3" aria-labelledby="submit-heading">
        <h2 id="submit-heading" className="text-lg font-semibold">Сдача работы</h2>
        <p className="workspace-muted text-sm">
          Осталось попыток: {remaining} из {assignment.maxAttempts}. Файлов до {assignment.maxFiles}, до {fileSize(assignment.maxFileSizeBytes)} каждый и до {fileSize(assignment.maxTotalSizeBytes)} суммарно.
        </p>
        {assignment.allowedExtensions.length ? <p className="workspace-muted text-sm">Форматы: {assignment.allowedExtensions.join(', ').toUpperCase()}.</p> : null}
        {blocked ? <p>{blocked}</p> : (
          <form className="grid gap-3" onSubmit={submitWork}>
            <label className="grid gap-2 text-sm font-medium">
              Файлы работы
              <Input type="file" name="files" multiple={assignment.maxFiles > 1} accept={assignment.allowedExtensions.map((ext) => `.${ext}`).join(',') || undefined} required />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Комментарий к работе
              <textarea name="studentComment" maxLength={2000} rows={3} className="rounded-md border border-input bg-transparent px-3 py-2" />
            </label>
            <div><Button disabled={submit.isPending}><Upload aria-hidden="true" /> {submit.isPending ? 'Отправляем…' : 'Отправить работу'}</Button></div>
          </form>
        )}
        {submit.isSuccess ? <p role="status" className="text-sm">Работа отправлена.</p> : null}
        {validation || submit.isError ? <p role="alert" className="text-sm text-destructive">{validation || apiMessage(submit.error, 'Не удалось отправить работу.')}</p> : null}
      </section>
      <section className="workspace-card space-y-3">
        <h2 className="text-lg font-semibold">Мои попытки</h2>
        {attempts.data.length === 0 ? <p className="workspace-muted text-sm">Вы ещё не сдавали работу.</p> : (
          <ul className="divide-y divide-[var(--workspace-edge)]">
            {attempts.data.map((attempt) => (
              <li className="space-y-2 py-3" key={attempt.id}>
                <p className="font-medium">Попытка {attempt.attemptNumber} · {attempt.grade ? gradeText(attempt.grade) : 'Ожидает проверки'}</p>
                <time className="workspace-muted text-sm" dateTime={attempt.submittedAt}>{formatDate(attempt.submittedAt, true)}</time>
                {attempt.studentComment ? <p className="whitespace-pre-wrap text-sm">{attempt.studentComment}</p> : null}
                {attempt.grade?.comment ? <p className="whitespace-pre-wrap text-sm">Комментарий преподавателя: {attempt.grade.comment}</p> : null}
                {attempt.files.map((file) => <AttemptFile key={file.id} file={file} />)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function AttemptFile({ file }: { file: Submission['files'][number] }) {
  const download = useMutation({
    mutationFn: () => apiFetch<{ url: string }>(`/files/${file.id}/download`),
    onSuccess: ({ url }) => window.location.assign(url),
  })
  return (
    <div>
      <Button type="button" size="sm" variant="outline" onClick={() => download.mutate()} disabled={download.isPending}>
        <Download aria-hidden="true" /> {file.originalName}
      </Button>
      {download.isError ? <p role="alert" className="text-sm text-destructive">Не удалось скачать файл.</p> : null}
    </div>
  )
}

function fileSize(bytes: number) {
  return bytes >= 1024 ** 2
    ? `${(bytes / 1024 ** 2).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ`
    : `${Math.ceil(bytes / 1024)} КБ`
}

function validateFiles(files: File[], assignment: Assignment) {
  if (files.length === 0 || files.some((file) => file.size === 0)) return 'Приложите непустые файлы.'
  if (files.length > assignment.maxFiles) return `Можно приложить не больше ${assignment.maxFiles} файлов.`
  if (files.some((file) => file.size > assignment.maxFileSizeBytes)) return 'Один из файлов превышает допустимый размер.'
  if (files.reduce((total, file) => total + file.size, 0) > assignment.maxTotalSizeBytes) return 'Общий размер файлов превышает лимит.'
  if (assignment.allowedExtensions.length && files.some((file) => !assignment.allowedExtensions.some((ext) => file.name.toLowerCase().endsWith(`.${ext}`)))) {
    return 'Выберите файлы в одном из разрешённых форматов.'
  }
  return ''
}
