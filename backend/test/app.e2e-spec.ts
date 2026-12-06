import {
  INestApplication,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { HttpAdapterHost } from '@nestjs/core';
import {
  CourseStatus,
  MaterialType,
  NotificationType,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import cookieParser from 'cookie-parser';
import type {
  NextFunction,
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { API_PREFIX } from './../src/common/constants';
import { PrismaService } from './../src/prisma/prisma.service';
import { MaterialReleaseWorker } from './../src/modules/workers/material-release.worker';
import { ApiExceptionFilter } from './../src/common/http/api-exception.filter';

interface TokenResponse {
  accessToken: string;
}

interface UserResponse {
  id: number;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
}

interface AdminUsersListResponse {
  items: UserResponse[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface ImportUsersResponse {
  created: number;
  users: UserResponse[];
}

interface AuditLogsResponse {
  items: Array<{
    action: string;
    entity: string;
    entityId: number | null;
    metadata: Record<string, unknown> | null;
  }>;
  pagination: { total: number };
}

interface GroupResponse {
  id: number;
  name: string;
  studentCount: number;
  students: Array<{ id: number; email: string }>;
}

interface TeachingAssignmentResponse {
  id: number;
  teacher: { id: number; email: string };
  group: { id: number; name: string };
}

interface DisciplineResponse {
  id: number;
  name: string;
  teacherCount: number;
  groupCount: number;
  teachingAssignmentCount: number;
  teachers: Array<{ id: number; email: string }>;
  groups: Array<{ id: number; name: string }>;
  teachingAssignments: TeachingAssignmentResponse[];
}

interface NewsResponse {
  id: number;
  title: string;
  excerpt: string;
  bodyMarkdown?: string;
  targetRole: string;
  status: string;
  publishedAt: string | null;
}

interface NewsListResponse {
  items: NewsResponse[];
  pagination: { total: number };
}

interface TeacherAcademicOverview {
  role: 'teacher';
  disciplines: Array<{
    id: number;
    name: string;
    groups: Array<{
      teachingAssignmentId: number;
      id: number;
      name: string;
    }>;
  }>;
}

interface CourseDetailResponse {
  id: number;
  title: string;
  status: string;
  courseGroups: Array<{
    id: number;
    teachingAssignment: { group: { id: number; name: string } };
  }>;
  materials: Array<{
    id: number;
    title: string;
    releases: Array<{ id: number; courseGroupId: number; status: string }>;
  }>;
}

interface NotificationsResponse {
  items: Array<{
    id: number;
    type: string;
    referenceId: number | null;
    title: string | null;
    body: string | null;
    isRead: boolean;
  }>;
  unreadCount: number;
}

interface CourseTemplateResponse {
  id: number;
  title: string;
  version: number;
  isActive: boolean;
  blocks: Array<{ id: number; title: string; orderIndex: number }>;
  assignments: Array<{
    id: number;
    title: string;
    deadlineOffsetDays: number | null;
  }>;
}

interface AssignmentResponse {
  id: number;
  title: string;
  status: string;
  deadline: string | null;
  allowedExtensions: string[];
  maxAttempts: number;
  maxFiles: number;
  maxFileSizeBytes: number;
  maxTotalSizeBytes: number;
  allowLateSubmissions: boolean;
}

describe('App (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let materialReleaseWorker: MaterialReleaseWorker;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = moduleFixture.get(PrismaService);
    materialReleaseWorker = moduleFixture.get(MaterialReleaseWorker);
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix(API_PREFIX, {
      exclude: [
        { path: 'health', method: RequestMethod.GET },
        { path: 'health/ready', method: RequestMethod.GET },
      ],
    });
    app.use(cookieParser());
    app.use((req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
      req.requestId = req.header('x-request-id') ?? 'e2e-request-id';
      res.setHeader('x-request-id', req.requestId);
      next();
    });
    app.useGlobalFilters(
      new ApiExceptionFilter(moduleFixture.get(HttpAdapterHost)),
    );
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves explicitly public routes', async () => {
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}`)
      .expect(200)
      .expect('Hello World!');

    const health = await request(app.getHttpServer())
      .get('/health')
      .expect(200);
    expect(health.body as Record<string, unknown>).toEqual({
      status: 'ok',
      check: 'liveness',
      timestamp: expect.any(String),
    });

    const readiness = await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200);
    expect(readiness.body as Record<string, unknown>).toEqual(
      expect.objectContaining({
        status: 'ok',
        check: 'readiness',
        dependencies: {
          database: {
            status: 'up',
            latencyMs: expect.any(Number),
          },
        },
      }),
    );
  });

  it('blocks a protected route without an access token', () => {
    return request(app.getHttpServer())
      .get(`/${API_PREFIX}/courses`)
      .expect(401);
  });

  it('returns the documented error envelope and request ID', async () => {
    const response = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .set('x-request-id', 'frontend-contract-test')
      .send({
        email: 'not-an-email',
        password: '',
        unexpected: true,
      })
      .expect(400);

    expect(response.headers['x-request-id']).toBe('frontend-contract-test');
    expect(response.body).toEqual(
      expect.objectContaining({
        statusCode: 400,
        code: 'BAD_REQUEST',
        message: expect.any(String),
        details: expect.any(Array),
        timestamp: expect.any(String),
        path: `/${API_PREFIX}/auth/login`,
        requestId: 'frontend-contract-test',
      }),
    );
  });

  it('allows login for guests but blocks login and registration for authenticated users', async () => {
    const student = await login('student@demo.local');

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .send({
        email: 'student@demo.local',
        password: 'demo123',
      })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .send({
        email: 'new-student@demo.local',
        password: 'password123',
        name: 'New Student',
      })
      .expect(403);
  });

  it('uses a dedicated admin login without duplicating authentication', async () => {
    const adminResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/admin/login`)
      .send({ email: 'admin@demo.local', password: 'demo123' })
      .expect(201);
    expect((adminResponse.body as TokenResponse).accessToken).toEqual(
      expect.any(String),
    );
    expect(getRefreshCookie(adminResponse)).toContain('refreshToken=');

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/admin/login`)
      .send({ email: 'teacher@demo.local', password: 'demo123' })
      .expect(401);
  });

  it('enforces student, teacher and admin roles', async () => {
    const student = await login('student@demo.local');
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/users`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .put(`/${API_PREFIX}/submissions/1/grade`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .send({ score: 90 })
      .expect(403);

    const teacher = await login('teacher@demo.local');
    const gradeResponse = await request(app.getHttpServer())
      .put(`/${API_PREFIX}/submissions/1/grade`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ score: 90.5, comment: 'Исправленная оценка' })
      .expect(200);
    expect(gradeResponse.body).toEqual(
      expect.objectContaining({ submissionId: 1, score: '90.5' }),
    );

    await request(app.getHttpServer())
      .put(`/${API_PREFIX}/submissions/1/grade`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ result: 'passed' })
      .expect(400);

    const history = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/submissions/1/grade/history`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect(history.body).toEqual([
      expect.objectContaining({ revision: 1, score: '87.5' }),
      expect.objectContaining({ revision: 2, score: '90.5' }),
    ]);

    const admin = await login('admin@demo.local');
    const response = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/users`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    const users = response.body as AdminUsersListResponse;
    expect(users.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ email: 'admin@demo.local', role: 'admin' }),
      ]),
    );
  });

  it('shows personal submission history without exposing other attempts', async () => {
    const [firstStudent, secondStudent, teacher] = await Promise.all([
      login('student@demo.local'),
      login('student2@demo.local'),
      login('teacher2@demo.local'),
    ]);
    const endpoint = `/${API_PREFIX}/assignments/2/submissions/me`;

    const first = await request(app.getHttpServer())
      .get(endpoint)
      .set('Authorization', `Bearer ${firstStudent.accessToken}`)
      .expect(200);
    expect(first.body).toEqual([
      expect.objectContaining({
        student: expect.objectContaining({ email: 'student@demo.local' }),
        files: [expect.objectContaining({ originalName: 'schema-v1.sql' })],
      }),
    ]);

    const second = await request(app.getHttpServer())
      .get(endpoint)
      .set('Authorization', `Bearer ${secondStudent.accessToken}`)
      .expect(200);
    expect(second.body).toEqual([
      expect.objectContaining({
        student: expect.objectContaining({ email: 'student2@demo.local' }),
      }),
    ]);

    await request(app.getHttpServer()).get(endpoint).expect(401);
    await request(app.getHttpServer())
      .get(endpoint)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/assignments/2147483647/submissions/me`)
      .set('Authorization', `Bearer ${firstStudent.accessToken}`)
      .expect(404);
  });

  it('returns a role-specific academic overview and protects superadmin role assignment', async () => {
    const [student, teacher, admin] = await Promise.all([
      login('student@demo.local'),
      login('teacher@demo.local'),
      login('admin@demo.local'),
    ]);

    const studentOverview = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/academic/overview`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect(studentOverview.body).toEqual(
      expect.objectContaining({
        role: 'student',
        groups: expect.arrayContaining([
          expect.objectContaining({
            name: 'ИВТ-21',
            disciplines: expect.any(Array),
          }),
        ]),
      }),
    );

    const teacherOverview = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/academic/overview`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    expect(teacherOverview.body).toEqual(
      expect.objectContaining({
        role: 'teacher',
        disciplines: expect.arrayContaining([
          expect.objectContaining({ name: 'Алгоритмы и структуры данных' }),
        ]),
      }),
    );

    const adminOverview = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/academic/overview`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(adminOverview.body).toEqual(
      expect.objectContaining({
        role: 'admin',
        summary: expect.objectContaining({ users: 6, groups: 2 }),
      }),
    );

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/users`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        email: 'forbidden-superadmin@demo.local',
        fullName: 'Forbidden Superadmin',
        password: 'password123',
        role: 'superadmin',
      })
      .expect(403);

    const tenant = await prisma.tenant.findUniqueOrThrow({
      where: { domain: 'demo.local' },
    });
    const foreignTenant = await prisma.tenant.create({
      data: {
        name: 'E2E Foreign Tenant',
        domain: `foreign-${Date.now()}.e2e.local`,
      },
    });
    const foreignGroup = await prisma.group.create({
      data: {
        tenantId: foreignTenant.id,
        name: `FOREIGN-${Date.now()}`,
      },
    });
    const superadminEmail = 'e2e-superadmin@platform.local';
    const superadminPassword = 'e2e-superadmin-password';
    const superadminUser = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: superadminEmail,
        fullName: 'E2E Superadmin',
        passwordHash: await bcrypt.hash(superadminPassword, 12),
        role: UserRole.superadmin,
      },
    });
    try {
      const superadminResponse = await request(app.getHttpServer())
        .post(`/${API_PREFIX}/auth/admin/login`)
        .send({ email: superadminEmail, password: superadminPassword })
        .expect(201);
      const superadmin = superadminResponse.body as TokenResponse;
      const superadminRefreshCookie = getRefreshCookie(superadminResponse);

      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/superadmin/tenants`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(403);

      const tenantsResponse = await request(app.getHttpServer())
        .get(`/${API_PREFIX}/superadmin/tenants`)
        .set('Authorization', `Bearer ${superadmin.accessToken}`)
        .expect(200);
      expect(tenantsResponse.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: foreignTenant.id, isActive: true }),
        ]),
      );

      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/admin/groups`)
        .query({ search: foreignGroup.name })
        .set('Authorization', `Bearer ${superadmin.accessToken}`)
        .expect(200)
        .expect(({ body }: Response) => {
          expect((body as { items: unknown[] }).items).toEqual([]);
        });

      const contextResponse = await request(app.getHttpServer())
        .post(`/${API_PREFIX}/superadmin/tenant-context`)
        .set('Authorization', `Bearer ${superadmin.accessToken}`)
        .send({ tenantId: foreignTenant.id })
        .expect(201);
      const contextToken = (contextResponse.body as TokenResponse).accessToken;
      expect(contextResponse.body).toEqual(
        expect.objectContaining({
          context: expect.objectContaining({
            active: true,
            accountTenantId: tenant.id,
            tenant: expect.objectContaining({ id: foreignTenant.id }),
            expiresAt: expect.any(String),
          }),
        }),
      );

      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/admin/groups`)
        .query({ search: foreignGroup.name })
        .set('Authorization', `Bearer ${contextToken}`)
        .expect(200)
        .expect(({ body }: Response) => {
          expect((body as { items: unknown[] }).items).toEqual([
            expect.objectContaining({ id: foreignGroup.id }),
          ]);
        });

      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/users/me`)
        .set('Authorization', `Bearer ${contextToken}`)
        .expect(200)
        .expect(({ body }: Response) => {
          expect(body).toEqual(
            expect.objectContaining({
              id: superadminUser.id,
              tenantId: tenant.id,
            }),
          );
        });

      const tenantOverview = await request(app.getHttpServer())
        .get(`/${API_PREFIX}/academic/overview`)
        .set('Authorization', `Bearer ${contextToken}`)
        .expect(200);
      expect(tenantOverview.body).toEqual(
        expect.objectContaining({
          role: 'superadmin',
          mode: 'tenant',
          tenant: expect.objectContaining({ id: foreignTenant.id }),
        }),
      );

      const createdContextGroup = await request(app.getHttpServer())
        .post(`/${API_PREFIX}/admin/groups`)
        .set('Authorization', `Bearer ${contextToken}`)
        .send({ name: `CONTEXT-${Date.now()}` })
        .expect(201);
      expect(
        await prisma.group.findFirst({
          where: {
            id: (createdContextGroup.body as GroupResponse).id,
            tenantId: foreignTenant.id,
          },
        }),
      ).not.toBeNull();

      const contextStatus = await request(app.getHttpServer())
        .get(`/${API_PREFIX}/superadmin/tenant-context`)
        .set('Authorization', `Bearer ${contextToken}`)
        .expect(200);
      expect(contextStatus.body).toEqual(
        expect.objectContaining({ active: true, accountTenantId: tenant.id }),
      );

      const exitResponse = await request(app.getHttpServer())
        .delete(`/${API_PREFIX}/superadmin/tenant-context`)
        .set('Authorization', `Bearer ${contextToken}`)
        .expect(200);
      const baseTokenAfterExit = (exitResponse.body as TokenResponse)
        .accessToken;
      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/admin/groups`)
        .set('Authorization', `Bearer ${contextToken}`)
        .expect(401);

      const secondContextResponse = await request(app.getHttpServer())
        .post(`/${API_PREFIX}/superadmin/tenant-context`)
        .set('Authorization', `Bearer ${baseTokenAfterExit}`)
        .send({ tenantId: foreignTenant.id })
        .expect(201);
      const secondContextToken = (secondContextResponse.body as TokenResponse)
        .accessToken;

      const refreshedResponse = await request(app.getHttpServer())
        .post(`/${API_PREFIX}/auth/refresh`)
        .set('Cookie', superadminRefreshCookie)
        .expect(201);
      const refreshedBaseToken = (refreshedResponse.body as TokenResponse)
        .accessToken;
      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/admin/groups`)
        .set('Authorization', `Bearer ${secondContextToken}`)
        .expect(401);
      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/admin/groups`)
        .query({ search: foreignGroup.name })
        .set('Authorization', `Bearer ${refreshedBaseToken}`)
        .expect(200)
        .expect(({ body }: Response) => {
          expect((body as { items: unknown[] }).items).toEqual([]);
        });

      const superadminOverview = await request(app.getHttpServer())
        .get(`/${API_PREFIX}/academic/overview`)
        .set('Authorization', `Bearer ${superadmin.accessToken}`)
        .expect(200);
      expect(superadminOverview.body).toEqual(
        expect.objectContaining({
          role: 'superadmin',
          tenants: expect.arrayContaining([
            expect.objectContaining({ domain: 'demo.local' }),
          ]),
        }),
      );
    } finally {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ tenantId: foreignTenant.id }, { userId: superadminUser.id }],
        },
      });
      await prisma.user.delete({ where: { id: superadminUser.id } });
      await prisma.tenant.delete({ where: { id: foreignTenant.id } });
    }
  });

  it('supports the tenant-scoped admin user lifecycle', async () => {
    const admin = await login('admin@demo.local');
    const adminProfile = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/users/me`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    const adminId = (adminProfile.body as UserResponse).id;
    const email = `managed-${Date.now()}@demo.local`;

    const createdResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/users`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        email,
        fullName: 'Managed Student',
        role: 'student',
        password: 'managed-password',
      })
      .expect(201);
    const createdUser = createdResponse.body as UserResponse;

    expect(createdUser).toEqual(
      expect.objectContaining({
        email,
        fullName: 'Managed Student',
        role: 'student',
        isActive: true,
      }),
    );
    expect(createdUser).not.toHaveProperty('passwordHash');

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/users`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        email,
        fullName: 'Duplicate Student',
        role: 'student',
        password: 'managed-password',
      })
      .expect(409);

    const listResponse = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/users`)
      .query({
        page: 1,
        limit: 5,
        search: 'managed student',
        role: 'student',
        isActive: 'true',
      })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    const users = listResponse.body as AdminUsersListResponse;
    expect(users.items).toEqual([
      expect.objectContaining({ id: createdUser.id, email }),
    ]);
    expect(users.pagination).toEqual({
      page: 1,
      limit: 5,
      total: 1,
      totalPages: 1,
    });

    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/users/${createdUser.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
      .expect(({ body }: Response) => {
        expect(body).toEqual(expect.objectContaining({ email }));
      });

    await request(app.getHttpServer())
      .put(`/${API_PREFIX}/admin/users/${createdUser.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({})
      .expect(400);

    const updatedResponse = await request(app.getHttpServer())
      .put(`/${API_PREFIX}/admin/users/${createdUser.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        fullName: 'Managed Teacher',
        role: 'teacher',
        password: 'updated-password',
      })
      .expect(200);
    expect(updatedResponse.body).toEqual(
      expect.objectContaining({
        id: createdUser.id,
        fullName: 'Managed Teacher',
        role: 'teacher',
      }),
    );

    const managedLogin = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .send({ email, password: 'updated-password' })
      .expect(201);
    const managedRefreshCookie = getRefreshCookie(managedLogin);

    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(400);

    const deactivatedResponse = await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/admin/users/${createdUser.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(deactivatedResponse.body).toEqual(
      expect.objectContaining({ id: createdUser.id, isActive: false }),
    );

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/refresh`)
      .set('Cookie', managedRefreshCookie)
      .expect(401);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .send({ email, password: 'updated-password' })
      .expect(401);

    const inactiveList = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/users`)
      .query({ search: email, isActive: 'false' })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    const inactiveUsers = inactiveList.body as AdminUsersListResponse;
    expect(inactiveUsers.items).toEqual([
      expect.objectContaining({ id: createdUser.id, isActive: false }),
    ]);
  });

  it('imports CSV users atomically and records a safe tenant audit event', async () => {
    const admin = await login('admin@demo.local');
    const suffix = Date.now();
    const studentEmail = `csv-student-${suffix}@demo.local`;
    const teacherEmail = `csv-teacher-${suffix}@demo.local`;
    const rejectedEmail = `csv-rejected-${suffix}@demo.local`;
    const csv = [
      'email,fullName,role,password,isActive',
      `${studentEmail},"CSV, Student",student,password123,true`,
      `${teacherEmail},CSV Teacher,teacher,password456,false`,
    ].join('\r\n');

    try {
      const importedResponse = await request(app.getHttpServer())
        .post(`/${API_PREFIX}/admin/users/import`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .attach('file', Buffer.from(csv, 'utf8'), {
          filename: 'users.csv',
          contentType: 'text/csv',
        })
        .expect(201);
      const imported = importedResponse.body as ImportUsersResponse;
      expect(imported.created).toBe(2);
      expect(imported.users).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            email: studentEmail,
            fullName: 'CSV, Student',
            role: 'student',
            isActive: true,
          }),
          expect.objectContaining({
            email: teacherEmail,
            role: 'teacher',
            isActive: false,
          }),
        ]),
      );

      const rejectedCsv = [
        'email,fullName,role,password',
        'admin@demo.local,Existing Admin,student,password123',
        `${rejectedEmail},Must Not Exist,student,password123`,
      ].join('\n');
      await request(app.getHttpServer())
        .post(`/${API_PREFIX}/admin/users/import`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .attach('file', Buffer.from(rejectedCsv, 'utf8'), {
          filename: 'rejected.csv',
          contentType: 'text/csv',
        })
        .expect(409);
      expect(await prisma.user.count({ where: { email: rejectedEmail } })).toBe(
        0,
      );

      const auditResponse = await request(app.getHttpServer())
        .get(`/${API_PREFIX}/admin/audit-logs`)
        .query({ action: 'admin.users.importUsers', entity: 'User' })
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      const audit = auditResponse.body as AuditLogsResponse;
      expect(audit.pagination.total).toBeGreaterThanOrEqual(1);
      expect(audit.items[0]).toEqual(
        expect.objectContaining({
          action: 'admin.users.importUsers',
          entity: 'User',
          entityId: null,
          metadata: expect.objectContaining({
            method: 'POST',
            path: `/${API_PREFIX}/admin/users/import`,
          }),
        }),
      );
      expect(JSON.stringify(audit.items[0].metadata)).not.toContain(
        'password123',
      );
    } finally {
      await prisma.user.deleteMany({
        where: { email: { in: [studentEmail, teacherEmail, rejectedEmail] } },
      });
    }
  });

  it('manages groups, students and teacher-discipline-group assignments', async () => {
    const admin = await login('admin@demo.local');
    const [student, secondStudent, teacher] = await Promise.all([
      findAdminUser(admin.accessToken, 'student@demo.local'),
      findAdminUser(admin.accessToken, 'student2@demo.local'),
      findAdminUser(admin.accessToken, 'teacher@demo.local'),
    ]);
    const suffix = Date.now();
    const groupName = `TEST-${suffix}`;
    const disciplineName = `Тестовая дисциплина ${suffix}`;

    const createdGroupResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/groups`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        name: groupName,
        courseYear: 3,
        direction: 'Тестовое направление',
      })
      .expect(201);
    const group = createdGroupResponse.body as GroupResponse;
    expect(group).toEqual(
      expect.objectContaining({
        name: groupName,
        studentCount: 0,
        students: [],
      }),
    );

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/groups`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: groupName })
      .expect(409);

    const assignedGroupResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/groups/${group.id}/students`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ studentIds: [student.id, secondStudent.id] })
      .expect(200);
    const assignedGroup = assignedGroupResponse.body as GroupResponse;
    expect(assignedGroup.studentCount).toBe(2);
    expect(assignedGroup.students).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: student.id }),
        expect.objectContaining({ id: secondStudent.id }),
      ]),
    );

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/groups/${group.id}/students`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ studentIds: [teacher.id] })
      .expect(400);

    const groupsList = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/groups`)
      .query({ search: groupName, courseYear: 3 })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(groupsList.body).toEqual(
      expect.objectContaining({
        items: [expect.objectContaining({ id: group.id, studentCount: 2 })],
      }),
    );

    const updatedGroupResponse = await request(app.getHttpServer())
      .put(`/${API_PREFIX}/admin/groups/${group.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ direction: 'Обновлённое направление' })
      .expect(200);
    expect(updatedGroupResponse.body).toEqual(
      expect.objectContaining({ direction: 'Обновлённое направление' }),
    );

    await request(app.getHttpServer())
      .delete(
        `/${API_PREFIX}/admin/groups/${group.id}/students/${secondStudent.id}`,
      )
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
      .expect(({ body }: Response) => {
        expect(body).toEqual(expect.objectContaining({ studentCount: 1 }));
      });

    const createdDisciplineResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/disciplines`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        name: disciplineName,
        description: 'Дисциплина для проверки назначений',
      })
      .expect(201);
    const discipline = createdDisciplineResponse.body as DisciplineResponse;

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/disciplines`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: disciplineName })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/disciplines/${discipline.id}/teachers`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ teacherIds: [teacher.id] })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/disciplines/${discipline.id}/groups`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ groupIds: [group.id] })
      .expect(200);

    const assignmentResponse = await request(app.getHttpServer())
      .post(
        `/${API_PREFIX}/admin/disciplines/${discipline.id}/teaching-assignments`,
      )
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ teacherId: teacher.id, groupId: group.id })
      .expect(201);
    const assignment = assignmentResponse.body as TeachingAssignmentResponse;
    expect(assignment).toEqual(
      expect.objectContaining({
        teacher: expect.objectContaining({ id: teacher.id }),
        group: expect.objectContaining({ id: group.id }),
      }),
    );

    await request(app.getHttpServer())
      .post(
        `/${API_PREFIX}/admin/disciplines/${discipline.id}/teaching-assignments`,
      )
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ teacherId: teacher.id, groupId: group.id })
      .expect(409);

    const disciplineDetailResponse = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/disciplines/${discipline.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(disciplineDetailResponse.body).toEqual(
      expect.objectContaining({
        teacherCount: 1,
        groupCount: 1,
        teachingAssignmentCount: 1,
      }),
    );

    await request(app.getHttpServer())
      .delete(
        `/${API_PREFIX}/admin/disciplines/${discipline.id}/groups/${group.id}`,
      )
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
      .expect(({ body }: Response) => {
        expect(body).toEqual(
          expect.objectContaining({
            groupCount: 0,
            teachingAssignmentCount: 0,
          }),
        );
      });

    await request(app.getHttpServer())
      .post(
        `/${API_PREFIX}/admin/disciplines/${discipline.id}/teaching-assignments`,
      )
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ teacherId: teacher.id, groupId: group.id })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/disciplines/${discipline.id}/groups`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ groupIds: [group.id] })
      .expect(200);

    const recreatedAssignmentResponse = await request(app.getHttpServer())
      .post(
        `/${API_PREFIX}/admin/disciplines/${discipline.id}/teaching-assignments`,
      )
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ teacherId: teacher.id, groupId: group.id })
      .expect(201);
    const recreatedAssignment =
      recreatedAssignmentResponse.body as TeachingAssignmentResponse;

    await request(app.getHttpServer())
      .delete(
        `/${API_PREFIX}/admin/disciplines/${discipline.id}/teaching-assignments/${recreatedAssignment.id}`,
      )
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/admin/disciplines/${discipline.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    const seededDisciplineList = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/disciplines`)
      .query({ search: 'Алгоритмы и структуры данных' })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    const seededDisciplineId = (
      seededDisciplineList.body as { items: Array<{ id: number }> }
    ).items[0]?.id;
    expect(seededDisciplineId).toEqual(expect.any(Number));
    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/admin/disciplines/${seededDisciplineId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(409);

    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/admin/groups/${group.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
  });

  it('manages Markdown news drafts, publication and role visibility', async () => {
    const [admin, student, teacher] = await Promise.all([
      login('admin@demo.local'),
      login('student@demo.local'),
      login('teacher@demo.local'),
    ]);
    const title = `News lifecycle ${Date.now()}`;

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/news`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        title: 'Unsafe raw HTML',
        bodyMarkdown: '<img src=x onerror=alert(1)>',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/news`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        title: 'Unsafe URL scheme',
        bodyMarkdown: '[click](javascript:alert(1))',
      })
      .expect(400);

    const createResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/news`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        title,
        bodyMarkdown: '# Заголовок\n\nТекст с **разметкой**.',
        targetRole: 'student',
      })
      .expect(201);
    const created = createResponse.body as NewsResponse;
    expect(created).toEqual(
      expect.objectContaining({
        title,
        status: 'draft',
        targetRole: 'student',
        publishedAt: null,
        bodyMarkdown: '# Заголовок\n\nТекст с **разметкой**.',
      }),
    );
    expect(created.excerpt).toContain('Заголовок');

    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/news/${created.id}`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(404);

    const beforePublish = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/news`)
      .query({ search: title })
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect((beforePublish.body as NewsListResponse).items).toHaveLength(0);

    const publishResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/news/${created.id}/publish`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(publishResponse.body).toEqual(
      expect.objectContaining({
        status: 'published',
        publishedAt: expect.any(String),
      }),
    );

    const studentList = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/news`)
      .query({ search: title })
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    const studentNews = (studentList.body as NewsListResponse).items;
    expect(studentNews).toHaveLength(1);
    expect(studentNews[0]).not.toHaveProperty('bodyMarkdown');

    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/news/${created.id}`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200)
      .expect(({ body }: Response) => {
        expect(body).toEqual(
          expect.objectContaining({
            id: created.id,
            bodyMarkdown: expect.any(String),
          }),
        );
      });

    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/news/${created.id}`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(404);

    const adminDrafts = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/news`)
      .query({ status: 'published', search: title })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect((adminDrafts.body as NewsListResponse).items).toHaveLength(1);

    await request(app.getHttpServer())
      .put(`/${API_PREFIX}/admin/news/${created.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ unknownField: true })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/admin/news/${created.id}/unpublish`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
      .expect(({ body }: Response) => {
        expect(body).toEqual(
          expect.objectContaining({ status: 'draft', publishedAt: null }),
        );
      });

    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/news/${created.id}`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/admin/news/${created.id}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
  });

  it('prepares a course and overrides material availability for one group', async () => {
    const [teacher, student] = await Promise.all([
      login('teacher@demo.local'),
      login('student@demo.local'),
    ]);
    const overviewResponse = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/academic/overview`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    const overview = overviewResponse.body as TeacherAcademicOverview;
    const algorithms = overview.disciplines.find(
      ({ name }) => name === 'Алгоритмы и структуры данных',
    );
    const targetGroup = algorithms?.groups.find(
      ({ name }) => name === 'ИВТ-21',
    );
    expect(algorithms).toBeDefined();
    expect(targetGroup).toBeDefined();

    const createCourseResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        disciplineId: algorithms?.id,
        title: `Подготовленный курс ${Date.now()}`,
        description: 'Курс создаётся заранее и публикуется позднее.',
      })
      .expect(201);
    const courseId = (createCourseResponse.body as { id: number }).id;
    expect(createCourseResponse.body).toEqual(
      expect.objectContaining({ status: 'draft' }),
    );

    const assignedResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses/${courseId}/groups`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ teachingAssignmentIds: [targetGroup?.teachingAssignmentId] })
      .expect(200);
    const assignedCourse = assignedResponse.body as CourseDetailResponse;
    const courseGroup = assignedCourse.courseGroups[0];
    expect(courseGroup.teachingAssignment.group.name).toBe('ИВТ-21');

    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const materialResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses/${courseId}/materials`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        title: 'Материал с индивидуальной датой',
        type: 'link',
        url: 'https://example.com/material',
        defaultAvailableAt: futureDate.toISOString(),
      })
      .expect(201);
    const material =
      materialResponse.body as CourseDetailResponse['materials'][number];
    expect(material.releases[0]).toEqual(
      expect.objectContaining({
        courseGroupId: courseGroup.id,
        status: 'scheduled',
      }),
    );

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses/${courseId}/publish`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);

    const hiddenMaterialCourse = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/courses/${courseId}`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect(
      (hiddenMaterialCourse.body as CourseDetailResponse).materials,
    ).toHaveLength(0);

    const dueMaterialResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses/${courseId}/materials`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        title: 'Автоматически опубликованный материал',
        type: 'link',
        url: 'https://example.com/automatic-material',
        defaultAvailableAt: new Date(Date.now() - 60_000).toISOString(),
      })
      .expect(201);
    const dueMaterial =
      dueMaterialResponse.body as CourseDetailResponse['materials'][number];
    const workerResult = await materialReleaseWorker.publishDue(new Date());
    expect(workerResult.published).toBeGreaterThanOrEqual(1);
    const workerRepeat = await materialReleaseWorker.publishDue(new Date());
    expect(workerRepeat.published).toBe(0);

    const studentProgress = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/courses/${courseId}/progress`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect(studentProgress.body).toEqual(
      expect.objectContaining({
        email: 'student@demo.local',
        totalAssignments: 0,
        progressPercent: 0,
        assignments: [],
      }),
    );

    await request(app.getHttpServer())
      .put(
        `/${API_PREFIX}/courses/${courseId}/materials/${material.id}/groups/${courseGroup.id}/release`,
      )
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ action: 'publish_now' })
      .expect(200)
      .expect(({ body }: Response) => {
        expect(body).toEqual(expect.objectContaining({ status: 'published' }));
      });

    await request(app.getHttpServer())
      .put(
        `/${API_PREFIX}/courses/${courseId}/materials/${material.id}/groups/${courseGroup.id}/release`,
      )
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ action: 'publish_now' })
      .expect(200);

    const visibleMaterialCourse = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/courses/${courseId}`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect(
      (visibleMaterialCourse.body as CourseDetailResponse).materials,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: material.id,
          title: 'Материал с индивидуальной датой',
        }),
      ]),
    );

    const progress = await request(app.getHttpServer())
      .get(
        `/${API_PREFIX}/courses/${courseId}/groups/${courseGroup.id}/progress`,
      )
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    expect(progress.body).toEqual(
      expect.objectContaining({
        group: expect.objectContaining({ name: 'ИВТ-21' }),
        students: expect.arrayContaining([
          expect.objectContaining({ email: 'student@demo.local' }),
        ]),
      }),
    );

    const notificationsResponse = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/notifications`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    const notifications = notificationsResponse.body as NotificationsResponse;
    const notification = notifications.items.find(
      ({ type, referenceId }) =>
        type === 'material_published' && referenceId === material.id,
    );
    expect(
      notifications.items.filter(
        ({ type, referenceId }) =>
          type === 'material_published' && referenceId === material.id,
      ),
    ).toHaveLength(1);
    expect(
      notifications.items.filter(
        ({ type, referenceId }) =>
          type === 'material_published' && referenceId === dueMaterial.id,
      ),
    ).toHaveLength(1);
    expect(notification).toEqual(
      expect.objectContaining({
        title: 'Новый материал: Материал с индивидуальной датой',
        body: expect.stringContaining('Алгоритмы и структуры данных'),
        isRead: false,
      }),
    );

    await request(app.getHttpServer())
      .patch(`/${API_PREFIX}/notifications/${notification?.id}/read`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200)
      .expect(({ body }: Response) => {
        expect(body).toEqual(expect.objectContaining({ isRead: true }));
      });
  });

  it('supports an immutable assignment chat with participant notifications', async () => {
    const [student, teacher] = await Promise.all([
      login('student@demo.local'),
      login('teacher2@demo.local'),
    ]);
    const studentMessage = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/assignments/2/chat`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .send({ content: 'Подскажите, можно ли пересдать лабораторную?' })
      .expect(201);
    const studentChatMessage = studentMessage.body as { id: number };
    expect(studentMessage.body).toEqual(
      expect.objectContaining({
        assignmentId: 2,
        content: 'Подскажите, можно ли пересдать лабораторную?',
        sender: expect.objectContaining({ role: 'student' }),
      }),
    );

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/assignments/2/chat`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ content: 'Да, отправьте новую попытку до дедлайна.' })
      .expect(201);

    const messages = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/assignments/2/chat`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect(messages.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          content: 'Подскажите, можно ли пересдать лабораторную?',
        }),
        expect.objectContaining({
          content: 'Да, отправьте новую попытку до дедлайна.',
        }),
      ]),
    );

    const teacherNotifications = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/notifications`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    expect((teacherNotifications.body as NotificationsResponse).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'chat_message',
          referenceId: studentChatMessage.id,
        }),
      ]),
    );
  });

  it('creates an academic-year run from a template and manages blocks and assignments', async () => {
    const [teacher, student] = await Promise.all([
      login('teacher@demo.local'),
      login('student@demo.local'),
    ]);
    const overviewResponse = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/academic/overview`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    const overview = overviewResponse.body as TeacherAcademicOverview;
    const algorithms = overview.disciplines.find(
      ({ name }) => name === 'Алгоритмы и структуры данных',
    );
    const targetGroup = algorithms?.groups.find(
      ({ name }) => name === 'ИВТ-21',
    );
    expect(algorithms).toBeDefined();
    expect(targetGroup).toBeDefined();

    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/course-templates`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(403);

    const templateResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/course-templates`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        disciplineId: algorithms?.id,
        title: `Шаблон алгоритмов ${Date.now()}`,
        description: 'Переиспользуемый шаблон для нового набора.',
      })
      .expect(201);
    const template = templateResponse.body as CourseTemplateResponse;

    const blockResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/course-templates/${template.id}/blocks`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        title: 'Модуль 1',
        orderIndex: 10,
        content: { kind: 'rich-text', text: 'Введение' },
      })
      .expect(201);
    const block = blockResponse.body as { id: number };

    await request(app.getHttpServer())
      .put(`/${API_PREFIX}/course-templates/${template.id}/blocks/${block.id}`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ title: 'Модуль 1. Основы', orderIndex: 1 })
      .expect(200);

    const templateAssignmentResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/course-templates/${template.id}/assignments`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        blockId: block.id,
        title: 'Практика по алгоритмам',
        gradingType: 'scored',
        maxScore: 100,
        deadlineOffsetDays: 14,
        allowedExtensions: ['pdf'],
        maxAttempts: 5,
        maxFiles: 1,
        maxFileSizeBytes: 5 * 1024 * 1024,
        maxTotalSizeBytes: 5 * 1024 * 1024,
        allowLateSubmissions: false,
      })
      .expect(201);
    const templateAssignment =
      templateAssignmentResponse.body as CourseTemplateResponse['assignments'][number];

    await request(app.getHttpServer())
      .put(
        `/${API_PREFIX}/course-templates/${template.id}/assignments/${templateAssignment.id}`,
      )
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ description: 'Обновлённое описание задания.' })
      .expect(200);

    const templateMaterialResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/course-templates/${template.id}/materials/links`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        blockId: block.id,
        title: 'Справочник шаблона',
        url: 'https://example.com/template-reference',
        availableOffsetDays: 7,
      })
      .expect(201);
    const templateMaterial = templateMaterialResponse.body as { id: number };

    const startsAt = new Date('2098-09-01T09:00:00.000Z');
    const runResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/course-templates/${template.id}/runs`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        academicYear: '2098/2099',
        semester: 1,
        startsAt: startsAt.toISOString(),
        endsAt: '2099-01-20T09:00:00.000Z',
        teachingAssignmentIds: [targetGroup?.teachingAssignmentId],
      })
      .expect(201);
    const run = runResponse.body as {
      id: number;
      academicYear: string;
      templateVersion: number;
      blocks: Array<{ id: number; title: string }>;
      assignments: AssignmentResponse[];
      materials: Array<{
        id: number;
        title: string;
        url: string | null;
        defaultAvailableAt: string | null;
        releases: Array<{ status: string; scheduledAt: string | null }>;
      }>;
    };
    expect(run).toEqual(
      expect.objectContaining({
        academicYear: '2098/2099',
        templateVersion: expect.any(Number),
      }),
    );
    expect(run.blocks).toEqual([
      expect.objectContaining({ title: 'Модуль 1. Основы' }),
    ]);
    expect(run.assignments).toHaveLength(1);
    expect(run.materials).toEqual([
      expect.objectContaining({
        title: 'Справочник шаблона',
        url: 'https://example.com/template-reference',
        defaultAvailableAt: new Date(
          startsAt.getTime() + 7 * 24 * 60 * 60 * 1000,
        ).toISOString(),
        releases: [
          expect.objectContaining({
            status: 'scheduled',
            scheduledAt: new Date(
              startsAt.getTime() + 7 * 24 * 60 * 60 * 1000,
            ).toISOString(),
          }),
        ],
      }),
    ]);
    const assignment = run.assignments[0];
    expect(assignment.deadline).toBe(
      new Date(startsAt.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    );
    expect(assignment).toEqual(
      expect.objectContaining({
        allowedExtensions: ['pdf'],
        maxAttempts: 5,
        maxFiles: 1,
        maxFileSizeBytes: 5 * 1024 * 1024,
        maxTotalSizeBytes: 5 * 1024 * 1024,
        allowLateSubmissions: false,
      }),
    );

    const extraBlockResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses/${run.id}/blocks`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ title: 'Дополнительный модуль', orderIndex: 2 })
      .expect(201);
    const extraBlock = extraBlockResponse.body as { id: number };
    await request(app.getHttpServer())
      .put(`/${API_PREFIX}/courses/${run.id}/blocks/${extraBlock.id}`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ title: 'Дополнительная практика' })
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/courses/${run.id}/blocks/${extraBlock.id}`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses/${run.id}/publish`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);

    const hiddenAssignments = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/courses/${run.id}/assignments`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect(hiddenAssignments.body).toEqual([]);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/assignments/${assignment.id}/publish`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);

    const visibleAssignments = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/courses/${run.id}/assignments`)
      .set('Authorization', `Bearer ${student.accessToken}`)
      .expect(200);
    expect(visibleAssignments.body).toEqual([
      expect.objectContaining({
        id: assignment.id,
        status: 'published',
        allowedExtensions: ['pdf'],
        maxAttempts: 5,
        maxFiles: 1,
      }),
    ]);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/assignments/${assignment.id}/close`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/assignments/${assignment.id}`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(409);

    const studentRecord = await prisma.user.findFirstOrThrow({
      where: { email: 'student@demo.local' },
    });
    const archivedSubmission = await prisma.submission.create({
      data: {
        assignmentId: assignment.id,
        studentId: studentRecord.id,
        attemptNumber: 1,
      },
    });

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses/${run.id}/archive`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200)
      .expect(({ body }: Response) => {
        expect(body).toEqual(
          expect.objectContaining({
            status: 'archived',
            archivedAt: expect.any(String),
            disciplineNameSnapshot: expect.any(String),
            teacherNameSnapshot: expect.any(String),
            courseGroups: [
              expect.objectContaining({
                groupNameSnapshot: expect.any(String),
                teacherNameSnapshot: expect.any(String),
              }),
            ],
          }),
        );
      });
    await request(app.getHttpServer())
      .put(`/${API_PREFIX}/submissions/${archivedSubmission.id}/grade`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ score: 90 })
      .expect(409);
    const admin = await login('admin@demo.local');
    await request(app.getHttpServer())
      .delete(
        `/${API_PREFIX}/admin/disciplines/${algorithms?.id}/teaching-assignments/${targetGroup?.teachingAssignmentId}`,
      )
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(409);
    await request(app.getHttpServer())
      .delete(
        `/${API_PREFIX}/course-templates/${template.id}/materials/${templateMaterial.id}`,
      )
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/courses/${run.id}/blocks`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ title: 'Нельзя изменить архив', orderIndex: 99 })
      .expect(409);

    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/course-templates/${template.id}`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/course-templates/${template.id}/runs`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ academicYear: '2099/2100' })
      .expect(409);
  });

  it('queues unreferenced MinIO objects and preserves shared material files', async () => {
    const teacher = await login('teacher@demo.local');
    const [tenant, teacherRecord, discipline] = await Promise.all([
      prisma.tenant.findUniqueOrThrow({ where: { domain: 'demo.local' } }),
      prisma.user.findFirstOrThrow({
        where: { email: 'teacher@demo.local' },
      }),
      prisma.discipline.findFirstOrThrow({
        where: {
          tenant: { domain: 'demo.local' },
          disciplineTeachers: {
            some: { teacher: { email: 'teacher@demo.local' } },
          },
        },
      }),
    ]);
    const course = await prisma.course.create({
      data: {
        disciplineId: discipline.id,
        teacherId: teacherRecord.id,
        title: `Cleanup lifecycle ${Date.now()}`,
      },
    });
    const template = await prisma.courseTemplate.create({
      data: {
        tenantId: tenant.id,
        disciplineId: discipline.id,
        ownerId: teacherRecord.id,
        title: `Shared file template ${Date.now()}`,
      },
    });
    const sharedPath = `tenants/${tenant.id}/templates/${template.id}/materials/shared.pdf`;
    const templateMaterial = await prisma.courseTemplateMaterial.create({
      data: {
        templateId: template.id,
        title: 'Shared PDF',
        type: MaterialType.file,
        filePath: sharedPath,
        originalName: 'shared.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 12,
        checksumSha256: 'test-shared-checksum',
        uploadedBy: teacherRecord.id,
      },
    });
    const courseMaterial = await prisma.material.create({
      data: {
        courseId: course.id,
        title: 'Shared PDF',
        type: MaterialType.file,
        filePath: sharedPath,
        originalName: 'shared.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 12,
        checksumSha256: 'test-shared-checksum',
        uploadedBy: teacherRecord.id,
      },
    });

    await request(app.getHttpServer())
      .delete(
        `/${API_PREFIX}/course-templates/${template.id}/materials/${templateMaterial.id}`,
      )
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    expect(
      await prisma.fileCleanupTask.findUnique({
        where: { filePath: sharedPath },
      }),
    ).toBeNull();

    await request(app.getHttpServer())
      .delete(
        `/${API_PREFIX}/courses/${course.id}/materials/${courseMaterial.id}`,
      )
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .expect(200);
    expect(
      await prisma.fileCleanupTask.findUniqueOrThrow({
        where: { filePath: sharedPath },
      }),
    ).toEqual(expect.objectContaining({ status: 'pending', attempts: 0 }));
  });

  it('immediately rejects access and refresh tokens of an inactive user', async () => {
    const tenant = await prisma.tenant.findUniqueOrThrow({
      where: { domain: 'demo.local' },
    });
    const email = 'inactive-session-e2e@demo.local';
    const password = 'inactive-session-password';
    const user = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email,
        fullName: 'Inactive Session Test',
        passwordHash: await bcrypt.hash(password, 12),
        role: UserRole.student,
      },
    });

    try {
      const loginResponse = await request(app.getHttpServer())
        .post(`/${API_PREFIX}/auth/login`)
        .send({ email, password })
        .expect(201);
      const accessToken = (loginResponse.body as TokenResponse).accessToken;
      const refreshCookie = getRefreshCookie(loginResponse);

      await prisma.user.update({
        where: { id: user.id },
        data: { isActive: false },
      });

      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/users/me`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);

      await request(app.getHttpServer())
        .post(`/${API_PREFIX}/auth/refresh`)
        .set('Cookie', refreshCookie)
        .expect(401);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it('blocks ambiguous logins and registration without a unique active organization', async () => {
    const original = await prisma.user.findFirstOrThrow({
      where: { email: 'student@demo.local' },
    });
    const otherTenant = await prisma.tenant.create({
      data: {
        name: 'Auth isolation test',
        domain: 'auth-isolation-e2e.local',
        users: {
          create: {
            email: original.email,
            fullName: 'Same email in another organization',
            role: UserRole.student,
            passwordHash: original.passwordHash,
          },
        },
      },
    });
    const api = request(app.getHttpServer());
    const credentials = { email: original.email, password: 'demo123' };

    try {
      await api.post(`/${API_PREFIX}/auth/login`).send(credentials).expect(401);
      await api
        .post(`/${API_PREFIX}/auth/register`)
        .send({ email: 'auth-register-e2e@demo.local', password: 'example123' })
        .expect(409);

      await prisma.tenant.update({
        where: { id: otherTenant.id },
        data: { isActive: false },
      });
      await api.post(`/${API_PREFIX}/auth/login`).send(credentials).expect(201);
    } finally {
      await prisma.tenant.delete({ where: { id: otherTenant.id } });
    }
  });

  it('prevents cross-tenant and cross-account ID access', async () => {
    const suffix = Date.now().toString(36);
    const tenantDomain = `security-${suffix}.local`;
    const password = 'cross-tenant-password';
    const passwordHash = await bcrypt.hash(password, 12);
    const foreign = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: `Security tenant ${suffix}`, domain: tenantDomain },
      });
      const [admin, teacher, student] = await Promise.all([
        tx.user.create({
          data: {
            tenantId: tenant.id,
            email: `admin-${suffix}@security.local`,
            fullName: 'Foreign Admin',
            passwordHash,
            role: UserRole.admin,
          },
        }),
        tx.user.create({
          data: {
            tenantId: tenant.id,
            email: `teacher-${suffix}@security.local`,
            fullName: 'Foreign Teacher',
            passwordHash,
            role: UserRole.teacher,
          },
        }),
        tx.user.create({
          data: {
            tenantId: tenant.id,
            email: `student-${suffix}@security.local`,
            fullName: 'Foreign Student',
            passwordHash,
            role: UserRole.student,
          },
        }),
      ]);
      const group = await tx.group.create({
        data: { tenantId: tenant.id, name: `SEC-${suffix}` },
      });
      const discipline = await tx.discipline.create({
        data: { tenantId: tenant.id, name: `Security ${suffix}` },
      });
      await tx.userGroup.create({
        data: { userId: student.id, groupId: group.id },
      });
      await Promise.all([
        tx.disciplineTeacher.create({
          data: { disciplineId: discipline.id, userId: teacher.id },
        }),
        tx.disciplineGroup.create({
          data: { disciplineId: discipline.id, groupId: group.id },
        }),
      ]);
      const teachingAssignment = await tx.teachingAssignment.create({
        data: {
          disciplineId: discipline.id,
          teacherId: teacher.id,
          groupId: group.id,
        },
      });
      const course = await tx.course.create({
        data: {
          disciplineId: discipline.id,
          teacherId: teacher.id,
          title: `Foreign course ${suffix}`,
          status: CourseStatus.published,
        },
      });
      await tx.courseGroup.create({
        data: {
          courseId: course.id,
          teachingAssignmentId: teachingAssignment.id,
        },
      });
      const notification = await tx.notification.create({
        data: {
          userId: student.id,
          type: NotificationType.news_published,
          title: 'Foreign notification',
        },
      });
      return { tenant, admin, teacher, student, group, course, notification };
    });

    try {
      const [localAdmin, localTeacher, localStudent, foreignStudent] =
        await Promise.all([
          login('admin@demo.local'),
          login('teacher@demo.local'),
          login('student@demo.local'),
          request(app.getHttpServer())
            .post(`/${API_PREFIX}/auth/login`)
            .send({ email: foreign.student.email, password })
            .expect(201)
            .then((response) => response.body as TokenResponse),
        ]);

      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/courses/${foreign.course.id}`)
        .set('Authorization', `Bearer ${foreignStudent.accessToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/admin/users/${foreign.student.id}`)
        .set('Authorization', `Bearer ${localAdmin.accessToken}`)
        .expect(404);

      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/admin/groups/${foreign.group.id}`)
        .set('Authorization', `Bearer ${localAdmin.accessToken}`)
        .expect(404);

      for (const token of [
        localAdmin.accessToken,
        localTeacher.accessToken,
        localStudent.accessToken,
      ]) {
        await request(app.getHttpServer())
          .get(`/${API_PREFIX}/courses/${foreign.course.id}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(404);
      }

      await request(app.getHttpServer())
        .patch(`/${API_PREFIX}/notifications/${foreign.notification.id}/read`)
        .set('Authorization', `Bearer ${localStudent.accessToken}`)
        .expect(404);
    } finally {
      await prisma.course.delete({ where: { id: foreign.course.id } });
      await prisma.tenant.delete({ where: { id: foreign.tenant.id } });
    }
  });

  it('rotates refresh tokens and revokes the active token on logout', async () => {
    const loginResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .send({
        email: 'student2@demo.local',
        password: 'demo123',
      })
      .expect(201);
    const originalCookie = getRefreshCookie(loginResponse);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .set('Cookie', originalCookie)
      .send({
        email: 'student2@demo.local',
        password: 'demo123',
      })
      .expect(403);

    const refreshResponse = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/refresh`)
      .set('Cookie', originalCookie)
      .expect(201);
    expect((refreshResponse.body as TokenResponse).accessToken).toEqual(
      expect.any(String),
    );
    const rotatedCookie = getRefreshCookie(refreshResponse);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/refresh`)
      .set('Cookie', originalCookie)
      .expect(401);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/logout`)
      .set('Cookie', rotatedCookie)
      .expect(201)
      .expect({ message: 'Logged out' });

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/refresh`)
      .set('Cookie', rotatedCookie)
      .expect(401);
  });

  it('reads and safely updates the current user profile', async () => {
    const email = 'profile-test@demo.local';
    const oldPassword = 'profile-password';
    const newPassword = 'new-profile-password';

    const registration = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email,
        password: oldPassword,
        name: 'Profile Test',
      })
      .expect(201);
    const accessToken = (registration.body as TokenResponse).accessToken;
    const originalRefreshCookie = getRefreshCookie(registration);

    const profile = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/users/me`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(profile.body).toEqual(
      expect.objectContaining({
        email,
        fullName: 'Profile Test',
        role: 'student',
        isActive: true,
      }),
    );
    expect(profile.body).not.toHaveProperty('passwordHash');

    await request(app.getHttpServer())
      .put(`/${API_PREFIX}/users/me`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ role: 'admin' })
      .expect(400);

    const updatedProfile = await request(app.getHttpServer())
      .put(`/${API_PREFIX}/users/me`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Updated Profile',
        currentPassword: oldPassword,
        newPassword,
      })
      .expect(200);

    expect(updatedProfile.body).toEqual(
      expect.objectContaining({
        email,
        fullName: 'Updated Profile',
        role: 'student',
      }),
    );
    expect(updatedProfile.body).not.toHaveProperty('passwordHash');

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/refresh`)
      .set('Cookie', originalRefreshCookie)
      .expect(401);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .send({ email, password: oldPassword })
      .expect(401);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .send({ email, password: newPassword })
      .expect(201);
  });

  async function login(email: string): Promise<TokenResponse> {
    const response = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/login`)
      .send({ email, password: 'demo123' })
      .expect(201);

    return response.body as TokenResponse;
  }

  async function findAdminUser(
    accessToken: string,
    email: string,
  ): Promise<UserResponse> {
    const response = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/admin/users`)
      .query({ search: email, limit: 100 })
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const users = (response.body as AdminUsersListResponse).items;
    const user = users.find((item) => item.email === email);
    if (!user) {
      throw new Error(`Seed user ${email} was not found`);
    }
    return user;
  }
});

function getRefreshCookie(response: Response): string {
  const cookies = response.headers['set-cookie'];
  if (!cookies?.[0]) {
    throw new Error('Response does not contain a refresh cookie');
  }

  return cookies[0].split(';', 1)[0];
}
