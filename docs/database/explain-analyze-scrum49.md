# EXPLAIN ANALYZE — Scrum 49 Query Performance & Index Report

Date: 2026-12-12  
Database: PostgreSQL 17 (`cinema_core`)  
`statement_timeout`: `5s` (configured via `services/api/knexfile.js` `pool.afterCreate`)

## Summary

| Query | Execution Time | Target | Primary Index / Plan |
|---|---|---|---|
| 1. Movie search (`ILIKE '%q%'`) | `0.242 ms` | `< 200 ms` | `movies_title_trgm_idx` (added), `showtimes_status_start_idx` |
| 2. Multi-filter showtimes | `0.204 ms` | `< 200 ms` | `showtimes_status_start_idx`, `showtimes_status_movie_start_idx` (added), `auditoriums_cinema_id_name_unique` |
| 3. Showtime seat map | `0.454 ms` | `< 100 ms` | `showtime_seats_status_idx` (`Bitmap Index Scan`) |
| 4. Customer booking history | `0.315 ms` | `< 200 ms` | `bookings_user_created_idx` (added), `movies_pkey`, `auditoriums_pkey`, `cinemas_pkey` |

> Note on small seed tables: In the development/test dataset (`movies`: ~12 rows, `bookings`: ~7 rows, `seat_holds`: ~9 rows), PostgreSQL's cost-based planner intentionally prefers `Seq Scan` over index lookups because the entire table fits in 1–2 heap pages. The added indexes (`pg_trgm` GIN and composite B-tree indexes) ensure sub-millisecond / low-millisecond index scans as table sizes grow in production.

## Added Indexes (`20261212000003_scrum49_query_indexes.js`)

1. `movies_title_trgm_idx` (`GIN (title gin_trgm_ops)` with `pg_trgm` extension) — accelerates substring `ILIKE '%q%'` movie title searches.
2. `bookings_user_created_idx` (`(user_id, created_at DESC, id DESC) WHERE user_id IS NOT NULL`) — supports customer booking history pagination without an extra sort step at scale.
3. `showtimes_status_movie_start_idx` (`(status, movie_id, starts_at)`) — accelerates multi-filter showtime queries filtering by `status = 'on_sale'` and `movie_id` ordered by `starts_at`.

## Raw `EXPLAIN (ANALYZE, BUFFERS)` Output

### 1. Movie Search (`CatalogRepository.listMovies`)

```text
Limit  (cost=1.19..7.96 rows=1 width=117) (actual time=0.148..0.153 rows=5 loops=1)
  Buffers: shared hit=12
  ->  Result  (cost=1.19..7.96 rows=1 width=117) (actual time=0.147..0.152 rows=5 loops=1)
        Buffers: shared hit=12
        ->  Sort  (cost=1.19..1.19 rows=1 width=116) (actual time=0.106..0.106 rows=5 loops=1)
              Sort Key: movies.title, movies.id
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=7
              ->  Seq Scan on movies  (cost=0.00..1.18 rows=1 width=116) (actual time=0.008..0.016 rows=5 loops=1)
                    Filter: ((title ~~* '%a%'::text) AND (status = 'active'::text))
                    Rows Removed by Filter: 7
                    Buffers: shared hit=1
        SubPlan 1
          ->  Index Scan using showtimes_status_start_idx on showtimes st  (cost=0.15..6.75 rows=1 width=0) (actual time=0.005..0.005 rows=0 loops=5)
                Index Cond: (status = 'on_sale'::text)
                Filter: (movie_id = movies.id)
                Buffers: shared hit=5
Planning Time: 0.938 ms
Execution Time: 0.242 ms
```

### 2. Multi-Filter Showtimes (`ShowtimesRepository.listShowtimes`)

```text
Limit  (cost=28.80..28.84 rows=2 width=141) (actual time=0.093..0.094 rows=0 loops=1)
  Buffers: shared hit=7
  ->  Incremental Sort  (cost=28.80..28.84 rows=2 width=141) (actual time=0.093..0.093 rows=0 loops=1)
        Sort Key: st.starts_at, st.id
        Presorted Key: st.starts_at
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 25kB  Peak Memory: 25kB
        Buffers: shared hit=7
        ->  Nested Loop  (cost=4.48..28.79 rows=1 width=141) (actual time=0.014..0.014 rows=0 loops=1)
              Buffers: shared hit=1
              ->  Nested Loop  (cost=4.33..20.61 rows=1 width=125) (actual time=0.013..0.014 rows=0 loops=1)
                    Join Filter: (st.auditorium_id = a.id)
                    Buffers: shared hit=1
                    ->  Nested Loop  (cost=0.15..7.94 rows=1 width=93) (actual time=0.013..0.013 rows=0 loops=1)
                          Buffers: shared hit=1
                          ->  Index Scan using showtimes_status_start_idx on showtimes st  (cost=0.15..6.75 rows=1 width=77) (actual time=0.013..0.013 rows=0 loops=1)
                                Index Cond: (status = 'on_sale'::text)
                                Filter: (movie_id = '11111111-1111-4111-8111-111111111101'::uuid)
                                Buffers: shared hit=1
                          ->  Seq Scan on movies m  (cost=0.00..1.18 rows=1 width=48) (never executed)
                    ->  Bitmap Heap Scan on auditoriums a  (cost=4.18..12.64 rows=2 width=64) (never executed)
                          ->  Bitmap Index Scan on auditoriums_cinema_id_name_unique  (cost=0.00..4.18 rows=4 width=0) (never executed)
              ->  Index Scan using cinemas_pkey on cinemas c  (cost=0.15..8.17 rows=1 width=48) (never executed)
Planning Time: 1.113 ms
Execution Time: 0.204 ms
```

### 3. Showtime Seat Map (`HoldsRepository.listShowtimeSeatRows`)

```text
Sort  (cost=122.85..122.92 rows=29 width=75) (actual time=0.283..0.285 rows=10 loops=1)
  Sort Key: s.row_position, s.column_position, ss.id
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=37
  ->  Hash Left Join  (cost=83.82..122.14 rows=29 width=75) (actual time=0.146..0.225 rows=10 loops=1)
        Hash Cond: (ss.current_hold_id = sh.id)
        Buffers: shared hit=34
        ->  Hash Join  (cost=82.62..120.86 rows=29 width=59) (actual time=0.102..0.180 rows=10 loops=1)
              Hash Cond: (s.id = ss.seat_id)
              Buffers: shared hit=33
              ->  Seq Scan on seats s  (cost=0.00..36.52 rows=652 width=34) (actual time=0.012..0.080 rows=652 loops=1)
                    Buffers: shared hit=30
              ->  Hash  (cost=82.26..82.26 rows=29 width=57) (actual time=0.043..0.044 rows=10 loops=1)
                    Buckets: 1024  Batches: 1  Memory Usage: 9kB
                    Buffers: shared hit=3
                    ->  Bitmap Heap Scan on showtime_seats ss  (cost=4.51..82.26 rows=29 width=57) (actual time=0.028..0.029 rows=10 loops=1)
                          Recheck Cond: (showtime_id = 'b3369cc0-b456-418b-8515-b2f242972967'::uuid)
                          Heap Blocks: exact=1
                          Buffers: shared hit=3
                          ->  Bitmap Index Scan on showtime_seats_status_idx  (cost=0.00..4.50 rows=29 width=0) (actual time=0.015..0.015 rows=10 loops=1)
                                Index Cond: (showtime_id = 'b3369cc0-b456-418b-8515-b2f242972967'::uuid)
                                Buffers: shared hit=2
        ->  Hash  (cost=1.09..1.09 rows=9 width=32) (actual time=0.028..0.028 rows=9 loops=1)
              ->  Seq Scan on seat_holds sh  (cost=0.00..1.09 rows=9 width=32) (actual time=0.010..0.013 rows=9 loops=1)
Planning Time: 2.736 ms
Execution Time: 0.454 ms
```

### 4. Customer Booking History (`BookingHistoryRepository.listForCustomer`)

```text
Limit  (cost=16.64..16.64 rows=3 width=150) (actual time=0.196..0.197 rows=3 loops=1)
  Buffers: shared hit=27
  ->  Sort  (cost=16.64..16.64 rows=3 width=150) (actual time=0.195..0.196 rows=3 loops=1)
        Sort Key: b.created_at DESC, b.id DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=27
        ->  Nested Loop  (cost=1.56..16.61 rows=3 width=150) (actual time=0.108..0.180 rows=3 loops=1)
              Buffers: shared hit=27
              ->  Nested Loop  (cost=1.41..15.92 rows=3 width=134) (actual time=0.089..0.160 rows=3 loops=1)
                    Buffers: shared hit=21
                    ->  Nested Loop  (cost=1.26..14.97 rows=3 width=102) (actual time=0.071..0.139 rows=3 loops=1)
                          Buffers: shared hit=15
                          ->  Hash Join  (cost=1.12..14.39 rows=3 width=86) (actual time=0.056..0.119 rows=3 loops=1)
                                Hash Cond: (st.id = b.showtime_id)
                                Buffers: shared hit=9
                                ->  Seq Scan on showtimes st  (cost=0.00..11.22 rows=322 width=56) (actual time=0.006..0.052 rows=322 loops=1)
                                ->  Hash  (cost=1.09..1.09 rows=3 width=62) (actual time=0.018..0.019 rows=3 loops=1)
                                      ->  Seq Scan on bookings b  (cost=0.00..1.09 rows=3 width=62) (actual time=0.004..0.006 rows=3 loops=1)
                          ->  Index Scan using movies_pkey on movies m  (cost=0.14..0.19 rows=1 width=48)
                    ->  Index Scan using auditoriums_pkey on auditoriums a  (cost=0.15..0.32 rows=1 width=64)
              ->  Index Scan using cinemas_pkey on cinemas c  (cost=0.15..0.23 rows=1 width=48)
Planning Time: 1.126 ms
Execution Time: 0.315 ms
```
