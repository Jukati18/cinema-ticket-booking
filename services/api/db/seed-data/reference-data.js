import { ID } from './ids.js';

/** Reference catalog data. First items follow ERD (Authentication_Du_lieu_mau_v3.xlsx) & OpenAPI v1.0. */

export const cinemas = [
  { id: ID.cinema(1), name: 'Cinema Quận 1', address: 'Quận 1, TP. Hồ Chí Minh' },
  { id: ID.cinema(2), name: 'Cinema Quận 7', address: 'Quận 7, TP. Hồ Chí Minh' },
  { id: ID.cinema(3), name: 'Cinema Thủ Đức', address: 'TP. Thủ Đức, TP. Hồ Chí Minh' },
  { id: ID.cinema(4), name: 'Cinema Gò Vấp', address: 'Quận Gò Vấp, TP. Hồ Chí Minh' },
];

export const auditoriums = [
  { n: 1, cinema: 1, name: 'Phòng 01', layout: 'small', formats: ['2D'] },
  { n: 2, cinema: 1, name: 'Phòng 02', layout: 'large', formats: ['2D', '3D'] },
  { n: 3, cinema: 2, name: 'Phòng 01', layout: 'large', formats: ['IMAX', '2D'] },
  { n: 4, cinema: 2, name: 'Phòng 02', layout: 'medium', formats: ['2D'] },
  { n: 5, cinema: 3, name: 'Phòng 01', layout: 'large', formats: ['2D', '3D'] },
  { n: 6, cinema: 3, name: 'Phòng 02', layout: 'medium', formats: ['2D'] },
  { n: 7, cinema: 4, name: 'Phòng 01', layout: 'medium', formats: ['2D'] },
  { n: 8, cinema: 4, name: 'Phòng 02', layout: 'large', formats: ['3D', '2D'] },
  { n: 9, cinema: 1, name: 'Phòng 03', layout: 'premiere', formats: ['2D', '3D'] },
  { n: 10, cinema: 2, name: 'Phòng 03', layout: 'studio', formats: ['2D'] },
].map((a) => ({ ...a, id: ID.auditorium(a.n), cinema_id: ID.cinema(a.cinema) }));

export const genres = [
  'Hành động', // 01
  'Khoa học viễn tưởng', // 02
  'Phiêu lưu', // 03
  'Trinh thám', // 04
  'Hài', // 05
  'Hoạt hình', // 06
  'Tình cảm', // 07
  'Kinh dị', // 08
  'Gia đình', // 09
].map((name, i) => ({ id: ID.genre(i + 1), name }));

// 10 movies: 1..5 follow ERD titles (5 is inactive with null poster); 6..10 expand catalog.
// Active poster paths match real assets under apps/web/public/movies/.
export const movies = [
  { n: 1, title: 'Hành trình giữa các vì sao', synopsis: 'Một phi hành đoàn tìm kiếm hành tinh mới.', d: 125, poster: '/movies/godzilla-tru-khong.jpg', age: 'T13', trailer: 'https://www.youtube.com/watch?v=example', g: [2, 3] },
  { n: 2, title: 'Bí mật thành phố', synopsis: 'Một thám tử truy tìm sự thật sau vụ mất tích.', d: 110, poster: '/movies/dau-truong-sinh-tu-binh-minh-ngay-chieu-quan.jpg', age: 'T16', trailer: null, g: [1, 4] },
  { n: 3, title: 'Mùa hè đáng nhớ', synopsis: 'Nhóm bạn trải qua kỳ nghỉ đầy bất ngờ.', d: 95, poster: '/movies/ngay-con-con-me.jpg', age: 'P', trailer: null, g: [3, 5] },
  { n: 4, title: 'Vương quốc mây', synopsis: 'Một cô bé khám phá thế giới kỳ ảo trên mây.', d: 100, poster: '/movies/ma-mut-con-vuot-ky-bang-ha.jpg', age: 'P', trailer: 'https://www.youtube.com/watch?v=example4', g: [3, 6, 9] },
  { n: 5, title: 'Chuyến tàu cuối', synopsis: 'Hai người xa lạ gặp nhau trên chuyến tàu đêm.', d: 105, poster: null, age: null, trailer: null, g: [7], status: 'inactive' },
  { n: 6, title: 'Thung lũng ma quỷ', synopsis: 'Một ngôi làng cổ ẩn chứa lời nguyền chưa có lời giải.', d: 98, poster: '/movies/thong-long-ma-quy-cai-doi-mang.jpg', age: 'T18', trailer: 'https://www.youtube.com/watch?v=example6', g: [8] },
  { n: 7, title: 'Ramayana: Khởi nguồn huyền thoại', synopsis: 'Hành trình sử thi giữa ánh sáng và bóng tối.', d: 135, poster: '/movies/ramayana-khoi-nguon-mot-huyen-thoai.jpg', age: 'T13', trailer: 'https://www.youtube.com/watch?v=example7', g: [1, 3] },
  { n: 8, title: 'Chị chị em em 3', synopsis: 'Những bí mật gia đình dần hé lộ trong đêm tiệc.', d: 108, poster: '/movies/chi-chi-em-em-3.jpg', age: 'T16', trailer: null, g: [7, 4] },
  { n: 9, title: 'Bò sữa bay', synopsis: 'Chuyến phiêu lưu hài hước của chú bò mơ ước bay lên bầu trời.', d: 102, poster: '/movies/bo-sua-bay.jpg', age: 'P', trailer: 'https://www.youtube.com/watch?v=example9', g: [6, 9, 5] },
  { n: 10, title: 'Kiến lệ phiêu lưu ký', synopsis: 'Thế giới thu nhỏ bước vào hành trình giải cứu tổ kiến.', d: 118, poster: '/movies/kien-le-phieu-luu-ke.jpg', age: 'P', trailer: 'https://www.youtube.com/watch?v=example10', g: [6, 3, 9] },
];

// Chain-wide ticket prices in VND (ERD sheet "Showtime"). Couple = price for whole seat (2 people).
export const ticketPrices = [
  ['2D', 'standard', 75000], ['2D', 'vip', 95000], ['2D', 'couple', 160000],
  ['3D', 'standard', 110000], ['3D', 'vip', 130000], ['3D', 'couple', 230000],
  ['IMAX', 'standard', 150000], ['IMAX', 'vip', 170000], ['IMAX', 'couple', 310000],
];

// Chain-wide popcorn & drink combos (CB04 discontinued).
export const combos = [
  { n: 1, name: 'Combo đơn', description: '1 bắp vừa + 1 nước', price: 55000, is_active: true },
  { n: 2, name: 'Combo đôi', description: '1 bắp lớn + 2 nước', price: 85000, is_active: true },
  { n: 3, name: 'Combo nhóm', description: '2 bắp lớn + 4 nước', price: 155000, is_active: true },
  { n: 4, name: 'Combo đặc biệt', description: '1 bắp caramel + 1 nước', price: 75000, is_active: false },
];
