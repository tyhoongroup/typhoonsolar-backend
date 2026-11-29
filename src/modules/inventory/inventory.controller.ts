import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { CreateInventoryItemDto, UpdateInventoryItemDto } from './dto/inventory.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Roles(
    UserRole.ADMIN,
    UserRole.OPS_MANAGER,
    UserRole.STOCK_MANAGER,
    UserRole.MATERIAL_MANAGER,
    UserRole.SALESPERSON,
  )
  async findAll() {
    return this.inventoryService.findAll();
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.STOCK_MANAGER, UserRole.MATERIAL_MANAGER)
  async create(@Body() dto: CreateInventoryItemDto) {
    return this.inventoryService.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.STOCK_MANAGER, UserRole.MATERIAL_MANAGER)
  async update(@Param('id') id: string, @Body() dto: UpdateInventoryItemDto) {
    return this.inventoryService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.STOCK_MANAGER)
  async remove(@Param('id') id: string) {
    return this.inventoryService.remove(id);
  }
}

