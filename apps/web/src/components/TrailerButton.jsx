import { useRef, useState } from 'react';
import { X } from 'lucide-react';

function trailerSource(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  const host = url.hostname.replace(/^(www|m)\./, '');
  if (!['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) {
    return url.href;
  }
  const id = host === 'youtu.be' ? url.pathname.slice(1)
    : url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1];
  return /^[\w-]{11}$/.test(id) ? 'https://www.youtube.com/embed/' + id : null;
}

export default function TrailerButton({ movie, onOpenChange }) {
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  const src = trailerSource(movie.trailerUrl);
  if (!src) return null;
  const title = movie.trailerTitle || movie.title;

  function toggle(active) {
    setOpen(active);
    onOpenChange?.(active);
  }

  return <>
    <button className="trailer-button" onClick={() => {
      dialog.current.showModal();
      toggle(true);
    }}>Xem trailer</button>
    <dialog ref={dialog} aria-label={title} className="trailer-dialog" onClose={() => toggle(false)}>
      <form method="dialog" className="items-center">
        <strong>{title}</strong>
        <button className="grid size-11 shrink-0 place-items-center hover:text-rose-300" aria-label="Đóng trailer">
          <X size={32} aria-hidden="true" />
        </button>
      </form>
      {open && <iframe title={`Trailer ${title}`} src={src} allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; fullscreen" />}
      <a href={movie.trailerUrl} target="_blank" rel="noreferrer" className="inline-block mt-3 underline">Mở video trong tab mới</a>
    </dialog>
  </>;
}
