import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { MunicipalConfigPanel } from './municipal-config-panel';

const { list, save } = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
}));

vi.mock('@/services/municipal-config.service', () => ({
  municipalConfigService: { list, save },
}));

describe('MunicipalConfigPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    list.mockResolvedValue([]);
    save.mockImplementation(async (payload) => payload);
  });

  it('creates a municipality and persists its area catalog', async () => {
    render(<MunicipalConfigPanel />);
    await screen.findByText('No hay municipios configurados.');

    fireEvent.change(screen.getByLabelText('Identificador municipal (slug)'), {
      target: { value: 'funes' },
    });
    fireEvent.change(screen.getByLabelText('Nombre'), {
      target: { value: 'Funes' },
    });
    fireEvent.click(screen.getByRole('tab', { name: /Áreas y barrios/ }));
    fireEvent.change(screen.getByLabelText('Nueva área'), {
      target: { value: 'Alumbrado' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar área' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'funes',
        name: 'Funes',
        areas: [
          expect.objectContaining({
            slug: 'alumbrado',
            name: 'Alumbrado',
            isActive: true,
          }),
        ],
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Configuración municipal guardada.',
    );
  });

  it('enables a category on a loaded municipality and sends only DTO fields', async () => {
    const timestamps = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
    list.mockResolvedValue([
      {
        id: 'funes',
        name: 'Municipalidad de Funes',
        isActive: true,
        country: 'Argentina',
        province: null,
        defaultCity: 'Funes',
        timezone: 'America/Argentina/Buenos_Aires',
        allowedCountries: ['Argentina'],
        allowedAdminAreas: [],
        ...timestamps,
        categories: [],
        areas: [
          { municipalityId: 'funes', slug: 'obras_publicas', name: 'Obras Públicas', description: null, isActive: true, ...timestamps },
        ],
        neighborhoods: [],
        rules: [],
      },
    ]);

    render(<MunicipalConfigPanel />);
    fireEvent.click(await screen.findByRole('tab', { name: /Categorías/ }));
    expect(screen.getByText(/Sin categorías activas/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'Habilitar Agua y cloacas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const payload = save.mock.calls[0][0];
    expect(payload).not.toHaveProperty('createdAt');
    expect(payload).not.toHaveProperty('updatedAt');
    expect(payload.areas[0]).toEqual({
      slug: 'obras_publicas',
      name: 'Obras Públicas',
      isActive: true,
    });
    expect(payload.categories).toEqual([
      expect.objectContaining({ code: 'agua_y_cloacas', isActive: true, defaultPriority: 'media' }),
    ]);
    expect(payload.categories[0]).not.toHaveProperty('municipalityId');
  });
});