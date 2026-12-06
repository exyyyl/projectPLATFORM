import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentStatus,
  CourseStatus,
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { JwtPayload } from '../../common/decorators/current-user.decorator';
import { hasTenantAdminAccess } from '../../common/security/tenant-access';
import { PrismaService } from '../../prisma/prisma.service';
import { SendChatMessageDto } from './dto';

/** Чат по заданию (только create, без edit/delete). */
@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  async listMessages(assignmentId: number, user: JwtPayload) {
    await this.ensureAccessibleAssignment(assignmentId, user, false);
    const messages = await this.prisma.chatMessage.findMany({
      where: { assignmentId },
      include: {
        sender: { select: { id: true, fullName: true, role: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 500,
    });
    return messages.reverse();
  }

  async sendMessage(
    assignmentId: number,
    user: JwtPayload,
    dto: SendChatMessageDto,
  ) {
    const assignment = await this.ensureAccessibleAssignment(
      assignmentId,
      user,
      true,
    );
    return this.prisma.$transaction(async (tx) => {
      const message = await tx.chatMessage.create({
        data: { assignmentId, senderId: user.id, content: dto.content },
        include: {
          sender: { select: { id: true, fullName: true, role: true } },
        },
      });
      const recipientIds =
        user.role === UserRole.student
          ? [assignment.course.teacherId]
          : await this.findActiveStudentIds(tx, assignment.courseId);
      const recipients = [...new Set(recipientIds)].filter(
        (recipientId) => recipientId !== user.id,
      );
      if (recipients.length) {
        const data: Prisma.InputJsonValue = {
          messageId: message.id,
          assignmentId,
          courseId: assignment.courseId,
          senderId: user.id,
        };
        await tx.notification.createMany({
          data: recipients.map((recipientId) => ({
            userId: recipientId,
            type: NotificationType.chat_message,
            referenceId: message.id,
            referenceType: 'ChatMessage',
            title: `Сообщение: ${assignment.title}`,
            body: `${message.sender.fullName}: ${this.preview(dto.content)}`,
            data,
          })),
        });
      }
      return message;
    });
  }

  private async ensureAccessibleAssignment(
    assignmentId: number,
    user: JwtPayload,
    forWrite: boolean,
  ) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { course: { include: { discipline: true } } },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    if (forWrite && assignment.course.status === CourseStatus.archived) {
      throw new ConflictException('Archived assignment chats are read-only');
    }
    const manages =
      hasTenantAdminAccess(user, assignment.course.discipline.tenantId) ||
      (user.role === UserRole.teacher &&
        assignment.course.teacherId === user.id);
    if (manages) return assignment;
    if (user.role !== UserRole.student) {
      throw new ForbiddenException('You cannot access this assignment chat');
    }
    const visible =
      assignment.status !== AssignmentStatus.draft &&
      assignment.course.status === CourseStatus.published &&
      (await this.prisma.courseGroup.count({
        where: {
          courseId: assignment.courseId,
          teachingAssignment: {
            group: { userGroups: { some: { userId: user.id } } },
          },
        },
      })) > 0;
    if (!visible) throw new NotFoundException('Assignment not found');
    return assignment;
  }

  private async findActiveStudentIds(
    tx: Prisma.TransactionClient,
    courseId: number,
  ) {
    const students = await tx.user.findMany({
      where: {
        role: UserRole.student,
        isActive: true,
        userGroups: {
          some: {
            group: {
              teachingAssignments: {
                some: { courseGroups: { some: { courseId } } },
              },
            },
          },
        },
      },
      select: { id: true },
    });
    return students.map(({ id }) => id);
  }

  private preview(value: string) {
    return value.length <= 120 ? value : `${value.slice(0, 117)}...`;
  }
}
