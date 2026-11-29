import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateInventoryItemDto, UpdateInventoryItemDto } from './dto/inventory.dto';

const DEFAULT_INVENTORY_SEED = [
  { category: 'Solar Panels', brand: 'Waaree', subcategory: 'Topcon 580W', name: 'Solar Panel', description: 'Waaree Topcon 580W Bifacial ALMM Approved', unit: 'No', unitPrice: 12000, stockQty: 60, minStock: 10 },
  { category: 'Inverters', brand: 'Growatt', subcategory: 'On-Grid 6kW', name: 'Inverter', description: 'Growatt 6.0 kW On-Grid Dual MPPT with WiFi', unit: 'No', unitPrice: 35000, stockQty: 12, minStock: 3 },
  { category: 'Mounting Structure', brand: 'Typhoon HDG', subcategory: 'GI Pipe', name: 'GI Pipe 40/40', description: 'Galvanised Iron 2mm Hot-Dip', unit: 'No', unitPrice: 950, stockQty: 80, minStock: 10 },
  { category: 'Mounting Structure', brand: 'Typhoon HDG', subcategory: 'GI Pipe', name: 'GI Pipe 50/40', description: 'Heavy leg column', unit: 'No', unitPrice: 1150, stockQty: 60, minStock: 10 },
  { category: 'Mounting Structure', brand: 'Typhoon HDG', subcategory: 'GI Pipe', name: 'GI Pipe 25/25', description: 'Cross purlin bar', unit: 'No', unitPrice: 650, stockQty: 75, minStock: 10 },
  { category: 'Cables & Connectors', brand: 'Generic', subcategory: 'Connectors', name: 'MC4 Connector', description: 'IP67 waterproof pair', unit: 'No', unitPrice: 80, stockQty: 150, minStock: 20 },
  { category: 'Conduit & PVC', brand: 'Astral', subcategory: 'PVC Pipe', name: 'PVC Pipe', description: '25mm rigid conduit', unit: 'No', unitPrice: 120, stockQty: 120, minStock: 20 },
  { category: 'Conduit & PVC', brand: 'Astral', subcategory: 'Fittings', name: 'PVC Elbow', description: 'Conduit corner bend', unit: 'No', unitPrice: 25, stockQty: 200, minStock: 30 },
  { category: 'Conduit & PVC', brand: 'Astral', subcategory: 'Fittings', name: 'PVC T', description: 'Tee junction', unit: 'No', unitPrice: 30, stockQty: 100, minStock: 15 },
  { category: 'Cables & Connectors', brand: 'Polycab', subcategory: 'Earthing Cable', name: 'Polycab 2.5 Green Earthing Cable', description: 'Copper earthing cable', unit: 'Mtr', unitPrice: 42, stockQty: 500, minStock: 50 },
  { category: 'Cables & Connectors', brand: 'Polycab', subcategory: 'AC Cable', name: 'Polycab 4sqmm Black AC Cable', description: 'AC neutral', unit: 'Mtr', unitPrice: 55, stockQty: 500, minStock: 50 },
  { category: 'Cables & Connectors', brand: 'Polycab', subcategory: 'AC Cable', name: 'Polycab 4sqmm Red AC Cable', description: 'AC phase', unit: 'Mtr', unitPrice: 55, stockQty: 500, minStock: 50 },
  { category: 'Cables & Connectors', brand: 'Polycab', subcategory: 'DC Cable', name: 'Polycab 4sqmm Black DC Cable', description: 'Solar negative string', unit: 'Mtr', unitPrice: 68, stockQty: 600, minStock: 50 },
  { category: 'Cables & Connectors', brand: 'Polycab', subcategory: 'DC Cable', name: 'Polycab 4sqmm Red DC Cable', description: 'Solar positive string', unit: 'Mtr', unitPrice: 68, stockQty: 600, minStock: 50 },
  { category: 'Distribution', brand: 'L&T', subcategory: 'ACDB/DCDB', name: 'ACDB-DCDB Box', description: 'IP65 dual waterproof enclosure', unit: 'No', unitPrice: 3200, stockQty: 20, minStock: 4 },
  { category: 'Earthing & Protection', brand: 'TruePower', subcategory: 'Earthing Kit', name: 'Earthing Kit 1 Mtr', description: 'Pure copper-bonded rod', unit: 'No', unitPrice: 1200, stockQty: 30, minStock: 6 },
  { category: 'Earthing & Protection', brand: 'TruePower', subcategory: 'Chemical', name: 'Earthing Chemical Bag', description: 'BFC chemical compound', unit: 'No', unitPrice: 450, stockQty: 40, minStock: 8 },
];

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const count = await this.prisma.inventoryItem.count();
    if (count === 0) {
      await this.prisma.inventoryItem.createMany({ data: DEFAULT_INVENTORY_SEED });
    }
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
