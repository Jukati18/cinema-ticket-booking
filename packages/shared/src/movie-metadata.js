// Fictional credits for the ten reference movies only.
const referenceMovies = new Map();

function register(number, title, country, language, director, cast, releaseDate) {
  const id = '11111111-1111-4111-8111-1111111111' + String(number).padStart(2, '0');
  referenceMovies.set(id, { title, country, language, director, cast, releaseDate });
}

register(1, 'Hành trình giữa các vì sao', 'Hoa Kỳ', 'Tiếng Anh', 'Evan Reed', ['Mia Hale', 'Theo West'], '2026-11-06');
register(2, 'Bí mật thành phố', 'Việt Nam', 'Tiếng Việt', 'Trần Minh Khoa', ['Lê Hoài An', 'Nguyễn Duy Khải'], '2026-11-13');
register(3, 'Mùa hè đáng nhớ', 'Việt Nam', 'Tiếng Việt', 'Nguyễn Minh Hà', ['Trần Quỳnh An', 'Lê Gia Huy', 'Phạm Ngọc Linh'], '2026-11-20');
register(4, 'Vương quốc mây', 'Nhật Bản', 'Tiếng Nhật', 'Aki Mori', ['Hana Sato', 'Ren Ito'], '2026-11-13');
register(5, 'Chuyến tàu cuối', 'Việt Nam', 'Tiếng Việt', 'Đỗ Nhật Nam', ['Mai Hạ Vy', 'Vũ Hoàng Anh'], '2026-10-02');
register(6, 'Thung lũng ma quỷ', 'Thái Lan', 'Tiếng Thái', 'Narin Chai', ['Mali Suri', 'Krit Arun'], '2026-11-20');
register(7, 'Ramayana: Khởi nguồn huyền thoại', 'Ấn Độ', 'Tiếng Hindi', 'Ravi Anand', ['Neel Raj', 'Tara Dev'], '2026-11-06');
register(8, 'Chị chị em em 3', 'Việt Nam', 'Tiếng Việt', 'Võ Anh Thư', ['Đặng Minh Châu', 'Lý Thanh Mai'], '2026-11-27');
register(9, 'Bò sữa bay', 'Pháp', 'Tiếng Pháp', 'Luc Morel', ['Léa Blanc', 'Jules Martin'], '2026-11-06');
register(10, 'Kiến lệ phiêu lưu ký', 'Hoa Kỳ', 'Tiếng Anh', 'Nora Lane', ['Alex Bell', 'Ivy Brooks'], '2026-11-20');

const trailers = {
  1: ['-HhqsE1gK38', 'Godzilla Trừ Không'],
  2: ['fQl5AFwhcPo', 'Đấu Trường Sinh Tử: Bình Minh Ngày Chiêu Quân'],
  3: ['2fGs9SiBoiY', 'Ngày Con Còn Mẹ'],
  4: ['NnaPpOXeku4', 'Ma Mút Con Vượt Kỷ Băng Hà'],
  6: ['7ugPeTk79JI', 'Thòng Lọng Ma: Quỷ Cái Đòi Mạng'],
  7: ['kTjccQ-s3N8', 'Ramayana: Khởi Nguồn Một Huyền Thoại'],
  8: ['rwLELpYu57w', 'Chị Chị Em Em 3'],
  9: ['R8osFX8Dx6k', 'Bò Sữa Bay'],
  10: ['3C-28_91lCo', 'Kiến Lé Phiêu Lưu Ké'],
};

export function referenceMetadata(movie) {
  const sample = referenceMovies.get(movie.id);
  if (!sample || sample.title !== movie.title) return {};
  const { country, language, director, cast, releaseDate } = sample;
  const metadata = { country, language, director, cast, releaseDate };
  const trailer = trailers[Number(movie.id.slice(-2))];
  const url = movie.trailerUrl ?? movie.trailer_url;
  if (trailer && (!url || /^https:\/\/www\.youtube\.com\/watch\?v=example\d*$/.test(url))) {
    metadata.trailerUrl = 'https://www.youtube.com/watch?v=' + trailer[0];
    metadata.trailerTitle = trailer[1];
  }
  return metadata;
}
