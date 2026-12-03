import { Controller, Get, Post, Put, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { ServiceService } from './service.service';
import { AssignServiceTechDto, CreateServiceTicketDto, SubmitServiceReportDto } from './dto/service.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/service')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ServiceController {
  constructor(private readonly serviceService: ServiceService) {}

  @Get('technicians')
  async getTechnicians() {
    return this.serviceService.getTechnicians();
  }

  @Get('tickets')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.SERVICE_TECH)
  async getTickets(@CurrentUser() user: { id: string; role: UserRole }) {
    return this.serviceService.getTickets(user);
  }

  @Get('tickets/:id')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.SERVICE_TECH)
  async getTicketDetail(@Param('id') id: string) {
    return this.serviceService.getTicketDetail(id);
  }

  @Post('tickets')
  async createTicket(@Body() dto: CreateServiceTicketDto) {
    return this.serviceService.create(dto);
  }

  @Patch('tickets/:id/assign')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER)
  async assignTechnicianPatch(@Param('id') id: string, @Body() dto: AssignServiceTechDto) {
    return this.serviceService.assignTechnician(id, dto);
  }

  @Put('tickets/:id/assign')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER)
  async assignTechnicianPut(@Param('id') id: string, @Body() dto: AssignServiceTechDto) {
    return this.serviceService.assignTechnician(id, dto);
  }

  @Post('tickets/:id/report')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.SERVICE_TECH)
  async submitReport(@Param('id') id: string, @Body() dto: SubmitServiceReportDto) {
    return this.serviceService.submitReport(id, dto);
  }

  @Put('tickets/:id/report')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.SERVICE_TECH)
  async submitReportPut(@Param('id') id: string, @Body() dto: SubmitServiceReportDto) {
    return this.serviceService.submitReport(id, dto);
  }

  @Patch('tickets/:id/close')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER)
  async closeTicket(@Param('id') id: string) {
    return this.serviceService.closeTicket(id);
  }
}

