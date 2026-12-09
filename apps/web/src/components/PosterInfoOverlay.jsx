import { Label, Clock, Globe, Language } from 'iconoir-react';

export default function PosterInfoOverlay({ movie }) {
  return <div className="poster-info-overlay" aria-hidden="true"><h3>{movie.title}{movie.ageRating ? ` (${movie.ageRating})` : ''}</h3><ul><li><Label width={20} height={20}/><span>{movie.genres.join(', ')}</span></li><li><Clock width={20} height={20}/><span>{movie.durationMinutes} phút</span></li><li><Globe width={20} height={20}/><span>{movie.country || 'Đang cập nhật'}</span></li><li><Language width={20} height={20}/><span>{movie.language || 'Đang cập nhật'}</span></li></ul></div>;
}
