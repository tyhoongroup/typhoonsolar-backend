import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateInventoryItemDto, UpdateInventoryItemDto } from './dto/inventory.dto';

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.inventoryItem.findMany({
      orderBy: [{ category: 'asc' }, { brand: 'asc' }, { name: 'asc' }],
    });
  }

  async create(dto: CreateInventoryItemDto) {
    return this.prisma.inventoryItem.create({
      data: {
        category: dto.category.trim(),
        brand: dto.brand?.trim() || null,
        subcategory: dto.subcategory?.trim() || null,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        unit: dto.unit?.trim() || 'No',
        unitPrice: dto.unitPrice ?? 0,
        stockQty: dto.stockQty ?? 0,
        minStock: dto.minStock ?? 5,
      },
    });
  }

  async update(id: string, dto: UpdateInventoryItemDto) {
    const existing = await this.prisma.inventoryItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Inventory item not found.');

    const nextStock =
      typeof dto.stockDelta === 'number'
        ? Math.max(0, existing.stockQty + dto.stockDelta)
        : typeof dto.stockQty === 'number'
          ? Math.max(0, dto.stockQty)
          : existing.stockQty;

    return this.prisma.inventoryItem.update({
      where: { id },
      data: {
        category: dto.category !== undefined ? dto.category.trim() : existing.category,
        brand: dto.brand !== undefined ? dto.brand?.trim() || null : existing.brand,
        subcategory: dto.subcategory !== undefined ? dto.subcategory?.trim() || null : existing.subcategory,
        name: dto.name !== undefined ? dto.name.trim() : existing.name,
        description: dto.description !== undefined ? dto.description?.trim() || null : existing.description,
        unit: dto.unit !== undefined ? dto.unit.trim() : existing.unit,
        unitPrice: dto.unitPrice !== undefined ? dto.unitPrice : existing.unitPrice,
        stockQty: nextStock,
        minStock: dto.minStock !== undefined ? dto.minStock : existing.minStock,
      },
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.inventoryItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Inventory item not found.');
    return this.prisma.inventoryItem.delete({ where: { id } });
  }
}
