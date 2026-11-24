import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  JwtPayload,
} from '../../common/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import { SendChatMessageDto } from './dto';

@ApiTags('assignment chat')
@ApiBearerAuth()
@Controller('assignments')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get(':assignmentId/chat')
  @ApiOperation({ summary: 'List messages in an accessible assignment chat' })
  listMessages(
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.listMessages(assignmentId, user);
  }

  @Post(':assignmentId/chat')
  @ApiOperation({ summary: 'Send an immutable assignment chat message' })
  sendMessage(
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SendChatMessageDto,
  ) {
    return this.chatService.sendMessage(assignmentId, user, dto);
  }
}
