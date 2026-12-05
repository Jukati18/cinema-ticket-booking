import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { auditoriums, cinemas, combos, genres, movies, ticketPrices } from '../../db/seed-data/reference-data.js';
import { seatsOfAuditorium } from '../../db/seed-data/seat-layouts.js';
import { planShowtimes } from '../../db/seed-data/showtime-plan.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(apiRoot, '../..');
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('Core DB configuration, migrations and seed data', () => {
  it('configures knexfile for PostgreSQL with migrations and seeds directories', () => {
    for (const envName of ['development', 'test', 'production']) {
      expect(knexfile[envName].client).toBe('pg');
      expect(knexfile[envName].migrations.directory).toBe(path.join(apiRoot, 'db', 'migrations'));
      expect(knexfile[envName].seeds.directory).toBe(path.join(apiRoot, 'db', 'seeds'));
    }
  });

  it('exports up() and down() from every migration file', async () => {
    const dir = path.join(apiRoot, 'db', 'migrations');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
    expect(files.length).toBeGreaterThanOrEqual(5);

    for (const file of files) {
      const mod = await import(new URL(`../../db/migrations/${file}`, import.meta.url));
      expect(typeof mod.up).toBe('function');
      expect(typeof mod.down).toBe('function');
    }
  });

  it('exports seed() from every seed file', async () => {
    const dir = path.join(apiRoot, 'db', 'seeds');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
    expect(files.length).toBeGreaterThanOrEqual(3);

    for (const file of files) {
      const mod = await import(new URL(`../../db/seeds/${file}`, import.meta.url));
      expect(typeof mod.seed).toBe('function');
    }
  });

  it('meets catalog minimums (>=4 cinemas, >=10 movies, 9 ticket prices, valid poster assets)', () => {
    expect(cinemas.length).toBeGreaterThanOrEqual(4);
    expect(auditoriums.length).toBeGreaterThanOrEqual(8);
    expect(genres.length).toBeGreaterThanOrEqual(7);
    expect(movies.length).toBeGreaterThanOrEqual(10);
    expect(ticketPrices.length).toBe(9);
    expect(combos.length).toBeGreaterThanOrEqual(3);

    for (const movie of movies) {
      expect(UUID_V4_RE.test(ID.movie(movie.n))).toBe(true);
      if (movie.poster) {
        const assetPath = path.join(repoRoot, 'apps', 'web', 'public', movie.poster);
        expect(fs.existsSync(assetPath)).toBe(true);
      }
    }
  });

  it('generates standard, vip and couple seats with valid capacity and unique positions', () => {
    const counts = { standard: 0, vip: 0, couple: 0 };
    let inactiveCount = 0;

    for (const aud of auditoriums) {
      expect(UUID_V4_RE.test(aud.id)).toBe(true);
      const seats = seatsOfAuditorium(aud);
      const labels = new Set();
      const coords = new Set();

      for (const seat of seats) {
        expect(UUID_V4_RE.test(seat.id)).toBe(true);
        expect(seat.capacity).toBe(seat.seat_type === 'couple' ? 2 : 1);
        expect(labels.has(seat.label)).toBe(false);
        expect(coords.has(`${seat.row_position}:${seat.column_position}`)).toBe(false);
        labels.add(seat.label);
        coords.add(`${seat.row_position}:${seat.column_position}`);
        counts[seat.seat_type] += 1;
        if (!seat.is_active) inactiveCount += 1;
      }
    }

    expect(counts.standard).toBeGreaterThan(0);
    expect(counts.vip).toBeGreaterThan(0);
    expect(counts.couple).toBeGreaterThan(0);
    expect(inactiveCount).toBeGreaterThanOrEqual(1);
  });

  it('plans non-overlapping showtimes covering every active movie with deterministic IDs', () => {
    const fixedNow = Date.UTC(2026, 11, 1, 5, 0, 0); // 2026-12-01 12:00 VN
    const planA = planShowtimes(fixedNow, 7);
    const planB = planShowtimes(fixedNow, 7);

    expect(planA.length).toBeGreaterThan(0);
    expect(planA.map((s) => s.id)).toEqual(planB.map((s) => s.id));

    const byAud = new Map();
    const onSaleMovieIds = new Set();

    for (const st of planA) {
      expect(UUID_V4_RE.test(st.id)).toBe(true);
      expect(st.ends_at.getTime()).toBeGreaterThan(st.starts_at.getTime());
      if (st.status === 'on_sale') onSaleMovieIds.add(st.movie_id);
      if (!byAud.has(st.auditorium_id)) byAud.set(st.auditorium_id, []);
      byAud.get(st.auditorium_id).push(st);
    }

    for (const list of byAud.values()) {
      list.sort((a, b) => a.starts_at - b.starts_at);
      for (let i = 1; i < list.length; i++) {
        expect(list[i].starts_at.getTime()).toBeGreaterThanOrEqual(list[i - 1].ends_at.getTime());
      }
    }

    const activeMovies = movies.filter((m) => (m.status || 'active') === 'active');
    for (const m of activeMovies) {
      expect(onSaleMovieIds.has(ID.movie(m.n))).toBe(true);
    }
  });
});
