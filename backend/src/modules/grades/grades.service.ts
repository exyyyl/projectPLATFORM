import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CourseStatus,
  GradingType,
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { JwtPayload } from '../../common/decorators/current-user.decorator';
import { hasTenantAdminAccess } from '../../common/security/tenant-access';
import { PrismaService } from '../../prisma/prisma.service';
import { UpsertGradeDto } from './dto';

/** Выставление оценок (зачёт / баллы), уведомление студента. */
@Injectable()
export class GradesService {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(submissionId: number, user: JwtPayload, dto: UpsertGradeDto) {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: {
        student: { select: { id: true, fullName: true } },
        assignment: {
          include: {
            course: { include: { discipline: true, teacher: true } },
          },
        },
      },
    });
    if (!submission) throw new NotFoundException('Submission not found');
    const course = submission.assignment.course;
    const allowed =
      hasTenantAdminAccess(user, course.discipline.tenantId) ||
      (user.role === UserRole.teacher && course.teacherId === user.id);
    if (!allowed)
      throw new ForbiddenException('You cannot grade this submission');
    if (course.status === CourseStatus.archived) {
      throw new ConflictException('Archived course runs are read-only');
    }
    this.validate(
      dto,
      submission.assignment.gradingType,
      submission.assignment.maxScore,
    );

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.grade.findUnique({ where: { submissionId } });
      const grade = existing
        ? await tx.grade.update({
            where: { id: existing.id },
            data: {
              graderId: user.id,
              result: dto.result,
              score: dto.score,
              comment: dto.comment,
              gradedAt: new Date(),
              currentRevision: { increment: 1 },
            },
            include: {
              grader: { select: { id: true, fullName: true } },
            },
          })
        : await tx.grade.create({
            data: {
              submissionId,
              graderId: user.id,
              result: dto.result,
              score: dto.score,
              comment: dto.comment,
            },
            include: {
              grader: { select: { id: true, fullName: true } },
            },
          });
      await tx.gradeRevision.create({
        data: {
          gradeId: grade.id,
          submissionId,
          graderId: user.id,
          result: dto.result,
          score: dto.score,
          comment: dto.comment,
          revision: grade.currentRevision,
        },
      });
      const value =
        submission.assignment.gradingType === GradingType.scored
          ? `${dto.score}/${submission.assignment.maxScore}`
          : dto.result === 'passed'
            ? 'зачтено'
            : 'не зачтено';
      const data: Prisma.InputJsonValue = {
        gradeId: grade.id,
        submissionId,
        assignmentId: submission.assignmentId,
        courseId: course.id,
        disciplineId: course.disciplineId,
        teacherId: user.id,
        value,
      };
      await tx.notification.create({
        data: {
          userId: submission.studentId,
          type: NotificationType.grade_posted,
          referenceId: grade.id,
          referenceType: 'Grade',
          title: `Оценка: ${submission.assignment.title}`,
          body: `${grade.grader.fullName} · ${course.discipline.name} · ${value}`,
          data,
        },
      });
      return grade;
    });
  }

  async history(submissionId: number, user: JwtPayload) {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: {
        assignment: { include: { course: { include: { discipline: true } } } },
      },
    });
    if (!submission) throw new NotFoundException('Submission not found');
    const course = submission.assignment.course;
    const allowed =
      hasTenantAdminAccess(user, course.discipline.tenantId) ||
      (user.role === UserRole.teacher && course.teacherId === user.id) ||
      (user.role === UserRole.student && submission.studentId === user.id);
    if (!allowed)
      throw new ForbiddenException('You cannot view this grade history');
    return this.prisma.gradeRevision.findMany({
      where: { submissionId },
      include: { grader: { select: { id: true, fullName: true, role: true } } },
      orderBy: { revision: 'asc' },
    });
  }

  private validate(
    dto: UpsertGradeDto,
    gradingType: GradingType,
    maxScore: number | null,
  ) {
    if (gradingType === GradingType.scored) {
      if (dto.score === undefined || dto.result !== undefined) {
        throw new BadRequestException(
          'A scored grade requires score and forbids result',
        );
      }
      if (maxScore === null || dto.score > maxScore) {
        throw new BadRequestException(
          `score must not exceed maxScore ${maxScore}`,
        );
      }
      return;
    }
    if (dto.result === undefined || dto.score !== undefined) {
      throw new BadRequestException(
        'A pass/fail grade requires result and forbids score',
      );
    }
  }
}
