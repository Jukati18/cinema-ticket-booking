import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, PowerOff, Tags, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CheckboxGroup, Form, SelectField, TextAreaField, TextField, useZodForm } from '@/components/common/Form';
import { useAdminAuth } from '@/features/admin/auth-context';
import {
  AGE_CLASSIFICATIONS,
  MOVIE_API_STATUSES,
  MOVIE_API_STATUS_LABELS,
  adminMovieSchema,
  genreSchema,
} from '@/features/admin/schemas';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';

const RELEASE_STATUS_LABELS = {
  now_showing: 'Đang chiếu',
  coming_soon: 'Sắp chiếu',
};

const ageOptions = [
  { value: '', label: 'Chưa phân loại' },
  ...AGE_CLASSIFICATIONS.map((rating) => ({ value: rating, label: rating })),
];

const statusOptions = MOVIE_API_STATUSES.map((status) => ({
  value: status,
  label: MOVIE_API_STATUS_LABELS[status],
}));

function movieToFormValues(movie) {
  if (!movie) {
    return {
      title: '',
      synopsis: '',
      durationMinutes: '',
      ageClassification: '',
      posterUrl: '',
      trailerUrl: '',
      genreIds: [],
      status: 'active',
    };
  }
  return {
    title: movie.title || '',
    synopsis: movie.synopsis || '',
    durationMinutes: movie.durationMinutes ?? '',
    ageClassification: movie.ageClassification || '',
    posterUrl: movie.posterUrl || '',
    trailerUrl: movie.trailerUrl || '',
    genreIds: (movie.genres || []).map((g) => (typeof g === 'string' ? g : g.id)).filter(Boolean),
    status: movie.status || 'active',
  };
}

function MovieForm({ movie, genreOptions, busy, onSave, onCancel }) {
  const methods = useZodForm(adminMovieSchema, { defaultValues: movieToFormValues(movie) });
  return (
    <section className="panel admin-form-panel">
      <div className="form-heading">
        <h2>{movie ? `Sửa phim “${movie.title}”` : 'Thêm phim mới'}</h2>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Đóng</Button>
      </div>
      <Form methods={methods} className="admin-form" onSubmit={onSave}>
        <TextField name="title" label="Tên phim" placeholder="Nhập tên phim" />
        <TextField
          name="durationMinutes"
          label="Thời lượng (phút)"
          type="number"
          min="1"
          max="600"
          step="1"
          inputMode="numeric"
        />
        <TextAreaField name="synopsis" label="Tóm tắt nội dung" placeholder="Mô tả ngắn gọn về bộ phim" />
        <SelectField name="ageClassification" label="Phân loại độ tuổi" options={ageOptions} />
        <SelectField name="status" label="Trạng thái phát hành" options={statusOptions} />
        <TextField name="posterUrl" label="Poster" placeholder="https://… hoặc /movies/…" />
        <TextField name="trailerUrl" label="Trailer" placeholder="https://www.youtube.com/watch?v=…" />
        <div className="admin-full-span">
          {genreOptions.length > 0 ? (
            <CheckboxGroup name="genreIds" label="Thể loại" options={genreOptions} />
          ) : (
            <p className="muted">Chưa có danh sách thể loại từ máy chủ.</p>
          )}
        </div>
        <div className="actions">
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : movie ? 'Lưu thay đổi' : 'Thêm phim'}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Hủy</Button>
        </div>
      </Form>
    </section>
  );
}

function GenreForm({ genre, existingGenres, busy, onSave, onCancel, onDuplicate }) {
  const methods = useZodForm(genreSchema, { defaultValues: { name: genre?.name || '' } });

  function submit(values) {
    const normalized = values.name.trim().toLocaleLowerCase('vi');
    const duplicate = existingGenres.find(
      (item) => item.id !== genre?.id && item.name.trim().toLocaleLowerCase('vi') === normalized,
    );
    if (duplicate) {
      onDuplicate(`Thể loại “${duplicate.name}” đã tồn tại.`);
      return;
    }
    onSave(values);
  }

  return (
    <Form methods={methods} className="admin-genre-form" onSubmit={submit}>
      <TextField name="name" label={genre ? 'Sửa tên thể loại' : 'Tên thể loại mới'} placeholder="Ví dụ: Hành động" />
      <div className="actions">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? 'Đang lưu…' : genre ? 'Cập nhật thể loại' : 'Thêm thể loại'}
        </Button>
        {genre && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
            Hủy sửa
          </Button>
        )}
      </div>
    </Form>
  );
}

export function Component() {
  const client = useQueryClient();
  const { isAdmin } = useAdminAuth();
  const [releaseFilter, setReleaseFilter] = useState('all');
  const [editor, setEditor] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [showGenres, setShowGenres] = useState(false);
  const [editingGenre, setEditingGenre] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [deactivateSuggestion, setDeactivateSuggestion] = useState(null);
  const [localStatusOverrides, setLocalStatusOverrides] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');

  const moviesQuery = useQuery({
    queryKey: ['admin-movies'],
    queryFn: ({ signal }) => adminApi.listMovies(signal),
    retry: false,
  });

  const genresQuery = useQuery({
    queryKey: ['admin-genres'],
    queryFn: ({ signal }) => adminApi.listGenres(signal),
    retry: false,
  });

  const movies = useMemo(() => {
    const list = moviesQuery.data || [];
    return list.map((movie) => ({
      ...movie,
      status: localStatusOverrides[movie.id] || movie.status || 'active',
    }));
  }, [moviesQuery.data, localStatusOverrides]);

  const genres = useMemo(() => {
    if (genresQuery.data?.supported) {
      return [...genresQuery.data.items].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }
    const derived = new Map();
    for (const movie of movies) {
      for (const genre of movie.genres || []) {
        if (genre?.id && !derived.has(genre.id)) {
          derived.set(genre.id, { id: genre.id, name: genre.name });
        }
      }
    }
    return [...derived.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [genresQuery.data, movies]);

  const genresSupported = genresQuery.data?.supported ?? false;
  const genreOptions = useMemo(() => genres.map((g) => ({ value: g.id, label: g.name })), [genres]);

  const visibleMovies = useMemo(() => {
    if (releaseFilter === 'all') return movies;
    if (releaseFilter === 'inactive') return movies.filter((m) => m.status === 'inactive');
    return movies.filter((m) => m.releaseStatus === releaseFilter && m.status !== 'inactive');
  }, [movies, releaseFilter]);

  async function openEditMovie(movie) {
    setNotice('');
    setWarning('');
    setDeactivateSuggestion(null);
    setLoadingDetail(true);
    try {
      const detail = await adminApi.getMovie(movie.id);
      setEditor(detail);
    } catch (error) {
      setWarning(adminErrorText(error));
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleSaveMovie(values) {
    setBusy(true);
    setNotice('');
    setWarning('');
    setDeactivateSuggestion(null);
    try {
      const payload = {
        title: values.title,
        synopsis: values.synopsis || '',
        durationMinutes: Number(values.durationMinutes),
        ageClassification: values.ageClassification || null,
        posterUrl: values.posterUrl || null,
        trailerUrl: values.trailerUrl || null,
        genreIds: values.genreIds || [],
        status: values.status,
      };
      if (editor?.id) {
        const updated = await adminApi.updateMovie(editor.id, payload);
        setLocalStatusOverrides((prev) => ({ ...prev, [updated.id]: updated.status }));
        setNotice(
          updated.status === 'inactive'
            ? `Đã cập nhật và chuyển phim “${updated.title}” sang Ngừng chiếu.`
            : `Đã cập nhật phim “${updated.title}”.`,
        );
      } else {
        const created = await adminApi.createMovie(payload);
        setNotice(`Đã thêm phim “${created.title}”.`);
      }
      setEditor(null);
      await client.invalidateQueries({ queryKey: ['admin-movies'] });
    } catch (error) {
      setWarning(adminErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeactivateMovie(movie) {
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      await adminApi.updateMovie(movie.id, { status: 'inactive' });
      setLocalStatusOverrides((prev) => ({ ...prev, [movie.id]: 'inactive' }));
      setDeactivateSuggestion(null);
      setConfirmTarget(null);
      setNotice(`Đã chuyển phim “${movie.title}” sang trạng thái Ngừng chiếu (Đã kết thúc).`);
      await client.invalidateQueries({ queryKey: ['admin-movies'] });
    } catch (error) {
      setWarning(adminErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmTarget) return;
    setBusy(true);
    setNotice('');
    setWarning('');
    setDeactivateSuggestion(null);
    try {
      if (confirmTarget.kind === 'movie-delete') {
        await adminApi.deleteMovie(confirmTarget.item.id);
        setNotice(`Đã xóa phim “${confirmTarget.item.title}”.`);
        if (editor?.id === confirmTarget.item.id) setEditor(null);
        await client.invalidateQueries({ queryKey: ['admin-movies'] });
      } else if (confirmTarget.kind === 'movie-end') {
        await handleDeactivateMovie(confirmTarget.item);
        return;
      } else if (confirmTarget.kind === 'genre-delete') {
        await adminApi.deleteGenre(confirmTarget.item.id);
        setNotice(`Đã xóa thể loại “${confirmTarget.item.name}”.`);
        if (editingGenre?.id === confirmTarget.item.id) setEditingGenre(null);
        await client.invalidateQueries({ queryKey: ['admin-genres'] });
      }
      setConfirmTarget(null);
    } catch (error) {
      if (confirmTarget.kind === 'movie-delete' && error?.code === 'CONFLICT') {
        setWarning(adminErrorText(error, 'movie-delete'));
        setDeactivateSuggestion(confirmTarget.item);
      } else if (confirmTarget.kind === 'genre-delete' && error?.status === 404) {
        setWarning('Máy chủ hiện chưa mở endpoint /api/v1/genres để xóa thể loại.');
      } else {
        setWarning(adminErrorText(error, confirmTarget.kind === 'genre-delete' ? 'genre-delete' : 'movie-delete'));
      }
      setConfirmTarget(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveGenre(values) {
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      if (editingGenre?.id) {
        const updated = await adminApi.updateGenre(editingGenre.id, values);
        setNotice(`Đã cập nhật thể loại “${updated.name}”.`);
        setEditingGenre(null);
      } else {
        const created = await adminApi.createGenre(values);
        setNotice(`Đã thêm thể loại “${created.name}”.`);
      }
      await client.invalidateQueries({ queryKey: ['admin-genres'] });
    } catch (error) {
      if (error?.status === 404 || error?.code === 'NOT_FOUND') {
        setWarning('Máy chủ hiện chưa mở endpoint /api/v1/genres để lưu thể loại mới.');
      } else {
        setWarning(adminErrorText(error, 'genre-save'));
      }
    } finally {
      setBusy(false);
    }
  }

  function requestDeleteGenre(genre) {
    setNotice('');
    setWarning('');
    const linkedMovie = movies.find((m) => (m.genres || []).some((g) => g.id === genre.id || g.name === genre.name));
    if (linkedMovie) {
      setWarning(`Không thể xóa thể loại “${genre.name}” vì đang được gắn với phim “${linkedMovie.title}”.`);
      return;
    }
    setConfirmTarget({ kind: 'genre-delete', item: genre });
  }

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          {isAdmin
            ? 'Quản lý danh mục phim và thể loại kết nối dữ liệu máy chủ.'
            : 'Bạn đang xem danh mục phim (chỉ Admin mới được thêm, sửa hoặc xóa phim và thể loại).'}
        </p>
        <div className="admin-row-actions">
          <Button type="button" variant="outline" onClick={() => setShowGenres((prev) => !prev)}>
            <Tags size={16} aria-hidden="true" /> {showGenres ? 'Ẩn thể loại' : 'Quản lý thể loại'}
          </Button>
          {isAdmin && (
            <Button
              type="button"
              disabled={loadingDetail}
              onClick={() => {
                setEditor({ id: null });
                setNotice('');
                setWarning('');
                setDeactivateSuggestion(null);
              }}
            >
              <Plus size={16} aria-hidden="true" /> Thêm phim
            </Button>
          )}
        </div>
      </div>

      {loadingDetail && <p className="notice" role="status">Đang tải chi tiết phim…</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {warning && (
        <div className="notice admin-warning" role="alert">
          <p>{warning}</p>
          {isAdmin && deactivateSuggestion && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => handleDeactivateMovie(deactivateSuggestion)}
            >
              <PowerOff size={14} aria-hidden="true" /> Chuyển “{deactivateSuggestion.title}” sang Ngừng chiếu
            </Button>
          )}
        </div>
      )}

      {showGenres && (
        <section className="panel admin-form-panel" aria-label="Quản lý thể loại">
          <div className="form-heading">
            <h2>Thể loại phim ({genres.length})</h2>
            <Button type="button" variant="ghost" onClick={() => setShowGenres(false)}>Đóng</Button>
          </div>
          {!genresSupported && (
            <p className="muted">
              Danh sách thể loại hiện được tổng hợp từ dữ liệu phim trên máy chủ.
            </p>
          )}
          {isAdmin && (
            <GenreForm
              key={editingGenre?.id || 'new-genre'}
              genre={editingGenre}
              existingGenres={genres}
              busy={busy}
              onSave={handleSaveGenre}
              onCancel={() => setEditingGenre(null)}
              onDuplicate={(message) => {
                setNotice('');
                setWarning(message);
              }}
            />
          )}
          {genres.length === 0 ? (
            <p className="muted">Chưa có thể loại nào.</p>
          ) : (
            <ul className="admin-genre-list">
              {genres.map((genre) => (
                <li key={genre.id} className="admin-genre-chip">
                  <span>{genre.name}</span>
                  {isAdmin && (
                    <span className="admin-row-actions">
                      <button
                        type="button"
                        className="admin-mini-btn"
                        aria-label={`Sửa thể loại ${genre.name}`}
                        onClick={() => {
                          setEditingGenre(genre);
                          setWarning('');
                        }}
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="admin-mini-btn"
                        aria-label={`Xóa thể loại ${genre.name}`}
                        onClick={() => requestDeleteGenre(genre)}
                      >
                        Xóa
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {isAdmin && editor && (
        <MovieForm
          key={editor.id || 'new'}
          movie={editor.id ? editor : null}
          genreOptions={genreOptions}
          busy={busy}
          onSave={handleSaveMovie}
          onCancel={() => setEditor(null)}
        />
      )}

      {moviesQuery.isPending ? (
        <div className="panel"><p role="status">Đang tải danh sách phim…</p></div>
      ) : moviesQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(moviesQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => moviesQuery.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <DataTable
          rows={visibleMovies}
          rowKey={(movie) => movie.id}
          pageSize={8}
          searchPlaceholder="Tìm theo tên phim hoặc thể loại"
          getSearchText={(movie) =>
            `${movie.title} ${(movie.genres || []).map((g) => (typeof g === 'string' ? g : g.name)).join(' ')}`
          }
          emptyMessage="Chưa có phim nào phù hợp."
          toolbar={(
            <label className="admin-filter">
              Trạng thái chiếu
              <select
                aria-label="Lọc theo trạng thái phim"
                value={releaseFilter}
                onChange={(event) => setReleaseFilter(event.target.value)}
              >
                <option value="all">Tất cả</option>
                <option value="now_showing">Đang chiếu</option>
                <option value="coming_soon">Sắp chiếu</option>
                <option value="inactive">Ngừng chiếu</option>
              </select>
            </label>
          )}
          columns={[
            {
              id: 'title',
              header: 'Phim',
              cell: (movie) => (
                <span className="admin-movie">
                  {movie.posterUrl ? <img src={movie.posterUrl} alt="" /> : <span className="admin-poster-empty" />}
                  <span>
                    <strong>{movie.title}</strong>
                    <small>{(movie.genres || []).map((g) => (typeof g === 'string' ? g : g.name)).join(', ') || 'Chưa gắn thể loại'}</small>
                  </span>
                </span>
              ),
            },
            { id: 'duration', header: 'Thời lượng', cell: (movie) => `${movie.durationMinutes} phút` },
            { id: 'age', header: 'Độ tuổi', cell: (movie) => movie.ageClassification || '—' },
            {
              id: 'releaseStatus',
              header: 'Phát hành',
              cell: (movie) => {
                if (movie.status === 'inactive') {
                  return <span className="badge gold">Ngừng chiếu</span>;
                }
                return (
                  <span className={`badge ${movie.releaseStatus === 'now_showing' ? 'red' : 'blue'}`}>
                    {RELEASE_STATUS_LABELS[movie.releaseStatus] || 'Sắp chiếu'}
                  </span>
                );
              },
            },
            ...(isAdmin
              ? [
                  {
                    id: 'actions',
                    header: 'Thao tác',
                    cell: (movie) => (
                      <div className="admin-row-actions">
                        <Button type="button" size="sm" variant="outline" onClick={() => openEditMovie(movie)}>
                          <Pencil size={14} aria-hidden="true" /> Sửa
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setConfirmTarget({ kind: 'movie-end', item: movie })}
                        >
                          <PowerOff size={14} aria-hidden="true" /> Kết thúc
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmTarget({ kind: 'movie-delete', item: movie })}
                        >
                          <Trash2 size={14} aria-hidden="true" /> Xóa
                        </Button>
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        busy={busy}
        tone={confirmTarget?.kind === 'movie-end' ? 'warning' : 'danger'}
        title={
          confirmTarget?.kind === 'movie-delete'
            ? `Xóa phim “${confirmTarget?.item?.title}”?`
            : confirmTarget?.kind === 'movie-end'
              ? `Ngừng chiếu phim “${confirmTarget?.item?.title}”?`
              : `Xóa thể loại “${confirmTarget?.item?.name}”?`
        }
        description={
          confirmTarget?.kind === 'movie-delete'
            ? 'Phim đang có suất chiếu sẽ không thể xóa cứng mà cần chuyển sang trạng thái Ngừng chiếu (Đã kết thúc).'
            : confirmTarget?.kind === 'movie-end'
              ? 'Phim sẽ chuyển sang trạng thái Ngừng chiếu (inactive) và không còn hiển thị để khách đặt vé.'
              : 'Thể loại sẽ bị xóa khỏi danh mục nếu chưa được gắn cho phim nào.'
        }
        confirmLabel={confirmTarget?.kind === 'movie-end' ? 'Ngừng chiếu' : 'Xóa'}
        onConfirm={executeConfirm}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
}
