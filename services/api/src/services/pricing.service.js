import { ApiError } from '../utils/api-error.js';
import { buildPaginationMeta } from '../utils/query.js';

function toComboDto(row, { includeAdminFields = false } = {}) {
  const dto = {
    id: row.id,
    name: row.name,
    description: row.description && row.description.trim() ? row.description : null,
    priceAmount: Number(row.price),
  };
  if (includeAdminFields) {
    dto.isActive = Boolean(row.is_active);
  }
  return dto;
}

function toTicketPriceDto(row) {
  return {
    id: row.id,
    format: row.format,
    seatType: row.seat_type,
    priceAmount: Number(row.amount),
    isActive: Boolean(row.is_active),
  };
}

export class PricingService {
  constructor(pricingRepository) {
    this.pricingRepository = pricingRepository;
  }

  async listCombos({ includeInactive = false, page, pageSize, offset }) {
    const { rows, totalItems } = await this.pricingRepository.listCombos({ includeInactive, offset, pageSize });
    return {
      data: rows.map((row) => toComboDto(row, { includeAdminFields: includeInactive })),
      meta: buildPaginationMeta(page, pageSize, totalItems),
    };
  }

  async getComboById(comboId, { includeInactive = false } = {}) {
    const row = await this.pricingRepository.findComboById(comboId, { activeOnly: !includeInactive });
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Combo not found');
    }
    return {
      data: toComboDto(row, { includeAdminFields: includeInactive }),
    };
  }

  async createCombo(input) {
    const duplicate = await this.pricingRepository.findComboByName(input.name);
    if (duplicate) {
      throw new ApiError(409, 'CONFLICT', 'A combo with this name already exists', [
        { field: 'name', code: 'duplicate_name', message: 'Combo name already exists' },
      ]);
    }

    const row = await this.pricingRepository.createCombo(input);
    return {
      data: toComboDto(row, { includeAdminFields: true }),
    };
  }

  async updateCombo(comboId, updates) {
    const existing = await this.pricingRepository.findComboById(comboId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Combo not found');
    }

    if (updates.name !== undefined) {
      const duplicate = await this.pricingRepository.findComboByName(updates.name, comboId);
      if (duplicate) {
        throw new ApiError(409, 'CONFLICT', 'A combo with this name already exists', [
          { field: 'name', code: 'duplicate_name', message: 'Combo name already exists' },
        ]);
      }
    }

    const row = await this.pricingRepository.updateCombo(comboId, updates);
    return {
      data: toComboDto(row, { includeAdminFields: true }),
    };
  }

  async deleteCombo(comboId) {
    const existing = await this.pricingRepository.findComboById(comboId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Combo not found');
    }

    const usageCount = await this.pricingRepository.countBookingUsagesForCombo(comboId);
    if (usageCount > 0) {
      throw new ApiError(
        409,
        'CONFLICT',
        'Cannot delete combo that has already been ordered; deactivate it instead',
      );
    }

    try {
      await this.pricingRepository.deleteCombo(comboId);
    } catch (error) {
      if (error?.code === '23503') {
        throw new ApiError(
          409,
          'CONFLICT',
          'Cannot delete combo because it is referenced by existing bookings',
        );
      }
      throw error;
    }
  }

  async listTicketPrices(params) {
    const { rows, totalItems } = await this.pricingRepository.listTicketPrices(params);
    return {
      data: rows.map(toTicketPriceDto),
      meta: buildPaginationMeta(params.page, params.pageSize, totalItems),
    };
  }

  async upsertTicketPrices({ prices }) {
    const rows = await this.pricingRepository.upsertTicketPrices(prices);
    return {
      data: rows.map(toTicketPriceDto),
    };
  }

  async updateTicketPrice(priceId, updates) {
    const existing = await this.pricingRepository.findTicketPriceById(priceId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Ticket price rule not found');
    }

    const row = await this.pricingRepository.updateTicketPrice(priceId, updates);
    return {
      data: toTicketPriceDto(row),
    };
  }
}
