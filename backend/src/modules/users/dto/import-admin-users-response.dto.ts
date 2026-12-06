import { ApiProperty } from '@nestjs/swagger';
import { AdminUserResponseDto } from './admin-user-response.dto';

export class ImportAdminUsersResponseDto {
  @ApiProperty({ example: 25 })
  created: number;

  @ApiProperty({ type: [AdminUserResponseDto] })
  users: AdminUserResponseDto[];
}
