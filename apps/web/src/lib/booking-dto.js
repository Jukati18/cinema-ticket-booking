// Booking snapshots in conventions section 6 are flat, unlike showtime-list DTOs.
export function bookingShowtime(snapshot, fallback={}){
 const movie=snapshot.movie||{
  ...fallback.movie,
  title:snapshot.movieTitle ?? fallback.movie?.title,
  posterUrl:snapshot.moviePosterUrl ?? fallback.movie?.posterUrl ?? null,
  durationMinutes:fallback.movie?.durationMinutes ?? null,
 };
 return {...fallback,...snapshot,movie,cinemaName:snapshot.cinemaName||snapshot.cinema?.name||fallback.cinemaName,
  roomName:snapshot.auditoriumName||snapshot.screenName||snapshot.screen?.name||fallback.roomName,
  startsAt:snapshot.startTime,format:snapshot.format};
}
