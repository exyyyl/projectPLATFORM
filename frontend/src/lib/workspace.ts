import { queryOptions, useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'

export type Course = {
  id: number
  title: string
  description: string | null
  status: 'draft' | 'published' | 'archived'
  academicYear: string | null
  teacher: { fullName: string }
  discipline: { name: string }
}

export type Assignment = {
  id: number
  courseId: number
  title: string
  description: string | null
  status: 'draft' | 'published' | 'closed'
  deadline: string | null
  allowLateSubmissions: boolean
  maxAttempts: number
  maxFiles: number
  maxFileSizeBytes: number
  maxTotalSizeBytes: number
  allowedExtensions: string[]
}

export type Material = {
  id: number
  title: string
  type: 'file' | 'link'
  url: string | null
  originalName: string | null
}

export type CourseDetail = Course & {
  assignments: Assignment[]
  materials: Material[]
}

export type Grade = {
  score: string | number | null
  result: 'passed' | 'failed' | null
  comment: string | null
  gradedAt: string
}

export type Submission = {
  id: number
  attemptNumber: number
  submittedAt: string
  studentComment: string | null
  grade: Grade | null
  files: { id: number; originalName: string; sizeBytes: number }[]
}

export type CourseProgress = {
  course: { id: number; title: string }
  totalAssignments: number
  completedAssignments: number
  progressPercent: number
  assignments: {
    assignmentId: number
    title: string
    maxScore: number | null
    deadline: string | null
    assignmentStatus: Assignment['status']
    progressStatus: 'not_submitted' | 'pending_review' | 'failed' | 'completed'
    latestSubmission: Pick<Submission, 'id' | 'attemptNumber' | 'grade'> | null
  }[]
}

export type Notification = {
  id: number
  type: string
  title: string | null
  body: string | null
  createdAt: string
  isRead: boolean
  data?: { courseId?: number; assignmentId?: number; newsId?: number } | null
}

export type NewsItem = {
  id: number
  title: string
  excerpt: string
  publishedAt: string
  author: { fullName: string }
}

export const coursesQuery = queryOptions({
  queryKey: ['courses'],
  queryFn: ({ signal }) => apiFetch<Course[]>('/courses', { signal }),
})

export function progressQuery(courseId: number) {
  return queryOptions({
    queryKey: ['course-progress', courseId],
    queryFn: ({ signal }) => apiFetch<CourseProgress>(`/courses/${courseId}/progress`, { signal }),
  })
}

export const notificationsQuery = queryOptions({
  queryKey: ['notifications'],
  queryFn: ({ signal }) => apiFetch<{ items: Notification[]; unreadCount: number }>('/notifications', { signal }),
})

export function useNotifications(enabled = true) {
  return useQuery({ ...notificationsQuery, enabled })
}

const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' })
const timeFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

export function formatDate(value: string, withTime = false) {
  return (withTime ? timeFormat : dateFormat).format(new Date(value))
}

export function assignmentPath(courseId: number, assignmentId: number) {
  return `/courses/${courseId}/assignments/${assignmentId}`
}

export function gradeText(grade: Grade, maxScore?: number | null) {
  if (grade.score !== null) {
    const value = Number(grade.score).toLocaleString('ru-RU')
    return maxScore ? `${value} из ${maxScore}` : value
  }
  return grade.result === 'passed' ? 'Зачтено' : 'Не зачтено'
}
