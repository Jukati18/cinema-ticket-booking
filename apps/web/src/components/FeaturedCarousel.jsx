import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, Film } from 'lucide-react';
import TrailerButton from './TrailerButton';
import PosterInfoOverlay from './PosterInfoOverlay';

function relativePosition(index, active, count) {
  const distance = (index - active + count) % count;
  return distance > Math.floor(count / 2) ? distance - count : distance;
}

export default function FeaturedCarousel({ movies }) {
  const [slide, setSlide] = useState(0);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [focused, setFocused] = useState(false);
  const gesture = useRef(null);
  const dragged = useRef(false);
  const active = slide % movies.length;
  const movie = movies[active];

  function move(direction) {
    setSlide(current => (current + direction + movies.length) % movies.length);
  }

  useEffect(() => {
    if (movies.length < 2 || trailerOpen || interacting || focused ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      if (!document.hidden) setSlide(current => (current + 1) % movies.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [active, focused, interacting, movies.length, trailerOpen]);

  function finishSwipe(event) {
    const start = gesture.current;
    gesture.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < 45 || Math.abs(dx) <= Math.abs(event.clientY - start.y)) return;
    dragged.current = true;
    move(dx < 0 ? 1 : -1);
  }

  return <section className="featured-carousel" aria-label="Phim nổi bật"
    onPointerEnter={() => setInteracting(true)} onPointerLeave={() => setInteracting(false)}
    onFocus={() => setFocused(true)}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}
    onKeyDown={event => {
      if (trailerOpen || event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    }}>
    <div className="featured-stage" onPointerDown={event => {
      dragged.current = false;
      gesture.current = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    }} onPointerUp={finishSwipe} onPointerCancel={() => { gesture.current = null; }}
      onClickCapture={event => {
        if (!dragged.current || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
      }}>
      {movies.map((item, index) => {
        const offset = relativePosition(index, active, movies.length);
        return <Link key={item.id} to={'/movies/' + item.id} className="featured-poster" draggable={false}
          data-position={Math.min(Math.abs(offset), 3)}
          style={{ '--offset': offset, '--outer-side': Math.abs(offset) === 2 ? Math.sign(offset) : 0 }}
          tabIndex={Math.abs(offset) > 1 ? -1 : undefined}
          aria-hidden={Math.abs(offset) > 2 || undefined}
          aria-label={offset === 0 ? 'Xem chi tiết phim ' + item.title : 'Đưa phim vào giữa: ' + item.title}
          aria-current={offset === 0 || undefined}
          onClick={event => {
            if (offset === 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            setSlide(index);
          }}>
          {item.posterUrl && Math.abs(offset) <= 2 ? <img src={item.posterUrl} alt="" width="300" height="450"
            draggable={false} loading={offset === 0 ? 'eager' : 'lazy'} fetchPriority={offset === 0 ? 'high' : undefined} /> : <Film aria-hidden="true" />}
          {item.ageRating && <span className="poster-labels">
            <span className={`age-rating age-${item.ageRating.toLowerCase()}`}>
              <strong>{item.ageRating}</strong>
            </span>
          </span>}
          {offset === 0 && <PosterInfoOverlay movie={item} />}
        </Link>;
      })}
      {movies.length > 1 && <>
        <button type="button" className="featured-arrow featured-arrow-prev" aria-label="Phim trước" onClick={() => move(-1)}><ChevronLeft /></button>
        <button type="button" className="featured-arrow featured-arrow-next" aria-label="Phim tiếp theo" onClick={() => move(1)}><ChevronRight /></button>
      </>}
    </div>
    <div className="featured-info">
      <h1>{movie.title}</h1>
      <div className="featured-actions">
        <TrailerButton movie={movie} onOpenChange={setTrailerOpen}/>
      </div>
    </div>
  </section>;
}
