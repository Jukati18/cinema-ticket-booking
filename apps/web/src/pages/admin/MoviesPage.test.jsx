import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listMovies: vi.fn(),
    getMovie: vi.fn(),
    createMovie: vi.fn(),
    updateMovie: vi.fn(),
    deleteMovie: vi.fn(),
    listGenres: vi.fn(),
    createGenre: vi.fn(),
    updateGenre: vi.fn(),
    deleteGenre: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { ApiError } from '@/lib/http';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as MoviesPage } from './MoviesPage';

const GENRE_ACTION = { id: 'g1111111-1111-4111-8111-111111111111', name: 'Hành động' };
const GENRE_UNUSED = { id: 'g2222222-2222-4222-8222-222222222222', name: 'Tài liệu' };
const MOVIE_1 = {
  id: 'm1111111-1111-4111-8111-111111111111',
  title: 'Hành trình giữa các vì sao',
  posterUrl: '/movies/star.jpg',
  durationMinutes: 125,
  ageClassification: 'T13',
  releaseStatus: 'now_showing',
  genres: [GENRE_ACTION],
};

function renderMoviesPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/movies', element: <MoviesPage /> }], {
    initialEntries: ['/admin/movies'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider value={{ role: 'admin', isAdmin: true, isManager: false, assignedCinemaId: null }}>
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('MoviesPage (/admin/movies — UC14)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listMovies.mockResolvedValue([MOVIE_1]);
    adminApi.listGenres.mockResolvedValue({ supported: true, items: [GENRE_ACTION, GENRE_UNUSED] });
  });

  it('validates positive duration and creates movie via API (UC14-AC01, AC02)', async () => {
    const user = userEvent.setup();
    adminApi.createMovie.mockResolvedValue({ id: 'm2', title: 'Phim Mới' });

    renderMoviesPage();
    expect(await screen.findByText('Hành trình giữa các vì sao')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm phim' }));
    const formPanel = screen.getByRole('heading', { name: 'Thêm phim mới' }).closest('section');

    await user.type(screen.getByLabelText('Tên phim'), 'Phim Mới');
    await user.type(screen.getByLabelText('Thời lượng (phút)'), '0');
    await user.click(within(formPanel).getByRole('button', { name: 'Thêm phim' }));
    expect(await screen.findByText('Thời lượng phải lớn hơn 0')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Thời lượng (phút)'));
    await user.type(screen.getByLabelText('Thời lượng (phút)'), '110');
    await user.click(screen.getByLabelText('Hành động'));
    await user.click(within(formPanel).getByRole('button', { name: 'Thêm phim' }));

    expect(adminApi.createMovie).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Phim Mới',
        durationMinutes: 110,
        genreIds: [GENRE_ACTION.id],
        status: 'active',
      }),
    );
    expect(await screen.findByText('Đã thêm phim “Phim Mới”.')).toBeInTheDocument();
  });

  it('blocks hard deletion of movie with showtimes and offers deactivation (UC14-AC03)', async () => {
    const user = userEvent.setup();
    adminApi.deleteMovie.mockRejectedValue(
      new ApiError('CONFLICT', 'Cannot delete movie with existing showtimes', {}, { status: 409 }),
    );
    adminApi.updateMovie.mockResolvedValue({ ...MOVIE_1, status: 'inactive' });

    renderMoviesPage();
    expect(await screen.findByText('Hành trình giữa các vì sao')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xóa' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xóa' }));

    expect(
      await screen.findByText('Không thể xóa phim đang có suất chiếu. Hãy chuyển trạng thái phim sang Ngừng chiếu (Đã kết thúc).'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Chuyển “Hành trình giữa các vì sao” sang Ngừng chiếu/i }));
    expect(adminApi.updateMovie).toHaveBeenCalledWith(MOVIE_1.id, { status: 'inactive' });
  });

  it('prevents duplicate genre names and deleting genres linked to movies (UC14-AC04)', async () => {
    const user = userEvent.setup();
    renderMoviesPage();
    expect(await screen.findByText('Hành trình giữa các vì sao')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Quản lý thể loại' }));

    await user.type(screen.getByLabelText('Tên thể loại mới'), 'hành động');
    await user.click(screen.getByRole('button', { name: 'Thêm thể loại' }));
    expect(await screen.findByText('Thể loại “Hành động” đã tồn tại.')).toBeInTheDocument();
    expect(adminApi.createGenre).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Xóa thể loại Hành động' }));
    expect(
      await screen.findByText('Không thể xóa thể loại “Hành động” vì đang được gắn với phim “Hành trình giữa các vì sao”.'),
    ).toBeInTheDocument();
    expect(adminApi.deleteGenre).not.toHaveBeenCalled();
  });
});
