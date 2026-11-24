import { expect, test } from './fixtures'

test('opens the student cabinet, restores the session and submits a PDF', async ({ page }) => {
  const deadline = '2099-11-26T14:00:00.000Z'
  const course = {
    id: 7,
    title: 'Основы алгоритмизации',
    description: null,
    status: 'published',
    academicYear: null,
    teacher: { fullName: 'Анна Волкова' },
    discipline: { name: 'Алгоритмы' },
  }
  const assignment = {
    id: 14,
    courseId: course.id,
    title: 'Сортировка массивов',
    description: 'Приложите PDF с отчётом.',
    status: 'published',
    deadline,
    maxAttempts: 5,
    maxFiles: 1,
    maxFileSizeBytes: 5242880,
    maxTotalSizeBytes: 5242880,
    allowedExtensions: ['pdf'],
    allowLateSubmissions: false,
  }
  const attempt = {
    id: 90,
    attemptNumber: 1,
    submittedAt: '2026-11-24T11:00:00.000Z',
    studentComment: 'Отчёт на проверку',
    files: [{ id: 91, originalName: 'report.pdf', sizeBytes: 14 }],
    grade: null,
  }
  let signedIn = false
  let submitted = false
  let read = false

  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace(/^\/api/, '')

    if (path === '/auth/login') {
      expect(request.postDataJSON()).toEqual({ email: 'student@example.test', password: 'sample-pass' })
      signedIn = true
      return route.fulfill({ status: 201, json: { accessToken: 'browser-test-token' } })
    }
    if (path === '/auth/refresh') {
      return route.fulfill(signedIn
        ? { status: 201, json: { accessToken: 'browser-test-token' } }
        : { status: 401, json: { message: 'Refresh token is required' } })
    }
    if (path === '/auth/logout') {
      signedIn = false
      return route.fulfill({ status: 201, json: { message: 'Logged out' } })
    }
    expect(request.headers().authorization).toBe('Bearer browser-test-token')

    switch (path) {
      case '/users/me':
        return route.fulfill({ json: { id: 1, tenantId: 1, role: 'student', fullName: 'Мария Соколова', email: 'student@example.test' } })
      case '/academic/overview':
        return route.fulfill({ json: { role: 'student', groups: [{ id: 1, name: 'ИП1-1-25' }] } })
      case '/courses':
        return route.fulfill({ json: [course] })
      case '/courses/7/progress':
        return route.fulfill({ json: {
          course,
          totalAssignments: 1,
          completedAssignments: 0,
          progressPercent: 0,
          assignments: [{
            assignmentId: assignment.id,
            title: assignment.title,
            deadline,
            assignmentStatus: 'published',
            progressStatus: submitted ? 'pending_review' : 'not_submitted',
            latestSubmission: submitted ? attempt : null,
          }],
        } })
      case '/notifications':
        return route.fulfill({ json: {
          unreadCount: read ? 0 : 1,
          items: [{
            id: 1, title: 'Новый материал: Массивы', body: course.title,
            type: 'material_published', createdAt: '2026-11-24T11:00:00.000Z',
            isRead: read, data: { courseId: course.id },
          }],
        } })
      case '/notifications/1/read':
        expect(request.method()).toBe('PATCH')
        read = true
        return route.fulfill({ json: { id: 1, isRead: true } })
      case '/assignments/14':
        return route.fulfill({ json: assignment })
      case '/assignments/14/submissions/me':
        return route.fulfill({ json: submitted ? [attempt] : [] })
      case '/assignments/14/submissions':
        expect(request.method()).toBe('POST')
        expect(request.headers()['content-type']).toMatch(/^multipart\/form-data; boundary=/)
        expect(request.postData()).toContain('name="files"; filename="report.pdf"')
        submitted = true
        return route.fulfill({ status: 201, json: attempt })
      default:
        return route.fulfill({ status: 404, json: { message: 'Unexpected test request' } })
    }
  })

  await page.goto('/')
  await page.getByLabel('Электронная почта').fill('student@example.test')
  await page.getByLabel('Пароль').fill('sample-pass')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('heading', { name: 'Моя учёба' })).toBeVisible()
  await expect(page.getByRole('heading', { name: assignment.title })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: /Прогресс по курсу/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Моя учёба' })).toBeVisible()
  await page.getByRole('link', { name: /Уведомления/ }).click()
  await page.getByRole('button', { name: 'Отметить прочитанным' }).click()
  await expect(page.getByRole('button', { name: 'Отметить прочитанным' })).toHaveCount(0)

  await page.getByRole('link', { name: 'Главная' }).click()
  await page.getByRole('link', { name: 'Открыть задание' }).click()
  await expect(page.getByText(/Осталось попыток: 5 из 5/)).toBeVisible()
  await page.getByLabel('Файлы работы').setInputFiles({
    name: 'report.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  })
  await page.getByLabel('Комментарий к работе').fill(attempt.studentComment)
  await page.getByRole('button', { name: 'Отправить работу' }).click()
  await expect(page.getByText('Работа отправлена.')).toBeVisible()
  await expect(page.getByText('Попытка 1 · Ожидает проверки')).toBeVisible()
  await expect(page.getByText(/Осталось попыток: 4 из 5/)).toBeVisible()

  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page).toHaveURL('/login')
})
