const keys = ['revenueAmount', 'ticketsSold', 'capacity', 'occupiedCapacity'];

function withRate(totals) {
  const { capacity, occupiedCapacity } = totals;
  return { ...totals, occupancyRate: capacity > 0 ? Math.round(occupiedCapacity * 1000 / capacity) / 10 : 0 };
}

export function buildRevenueReport(rows) {
  const totals = { revenueAmount: 0, ticketsSold: 0, capacity: 0, occupiedCapacity: 0 };
  const days = new Map();
  const movies = new Map();
  const cinemas = new Map();

  function addToGroup(groups, key, label, metrics) {
    if (!groups.has(key)) groups.set(key, { ...label, revenueAmount: 0, ticketsSold: 0, capacity: 0, occupiedCapacity: 0 });
    const group = groups.get(key);
    for (const field of keys) group[field] += metrics[field];
  }

  const items = rows.map((row) => {
    const metrics = {
      revenueAmount: Number(row.revenue_amount ?? 0),
      ticketsSold: Number(row.tickets_sold ?? 0),
      capacity: Number(row.capacity ?? 0),
      occupiedCapacity: Number(row.occupied_capacity ?? 0),
    };
    for (const field of keys) totals[field] += metrics[field];
    addToGroup(days, row.local_date, { date: row.local_date }, metrics);
    addToGroup(movies, row.movie_id, { movieId: row.movie_id, movieTitle: row.movie_title }, metrics);
    addToGroup(cinemas, row.cinema_id, { cinemaId: row.cinema_id, cinemaName: row.cinema_name }, metrics);
    return withRate({
      id: row.id, movieId: row.movie_id, movieTitle: row.movie_title, cinemaId: row.cinema_id,
      cinemaName: row.cinema_name, roomName: row.room_name, startTime: row.starts_at.toISOString(), ...metrics,
    });
  });

  return {
    totalRevenueAmount: totals.revenueAmount,
    ticketsSold: totals.ticketsSold,
    totalCapacity: totals.capacity,
    occupiedCapacity: totals.occupiedCapacity,
    occupancyRate: withRate(totals).occupancyRate,
    items,
    byDay: [...days.values()].map(withRate),
    byMovie: [...movies.values()].map(withRate),
    byCinema: [...cinemas.values()].map(withRate),
  };
}
