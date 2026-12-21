// Cinestar catalog snapshots documented in docs/report/movie-metadata-sources.md.
const credits = {
  "11111111-1111-4111-8111-111111111107": {
    "title": "Ramayana: Khởi nguồn huyền thoại",
    "country": "Ấn Độ",
    "language": "Phụ đề tiếng Việt",
    "director": "Nitesh Tiwari",
    "cast": [
      "Ranbir Kapoor",
      "Yash",
      "Sai Pallavi",
      "Ravie Dubey",
      "Sunny Deol"
    ],
    "releaseDate": "2026-11-06"
  },
  "11111111-1111-4111-8111-111111111108": {
    "title": "Chị chị em em 3",
    "country": "Việt Nam",
    "language": "Tiếng Việt",
    "director": "Nguyễn Hữu Hoàng",
    "cast": [
      "Kỳ Duyên",
      "Steven Nguyễn",
      "Chi Pu",
      "Quốc Anh",
      "Ninh Dương Lan Ngọc",
      "NSND Lê Khanh"
    ],
    "releaseDate": "2026-10-30"
  },
  "11111111-1111-4111-8111-111111111109": {
    "title": "Bò sữa bay",
    "country": "Việt Nam",
    "language": "Tiếng Việt",
    "director": "Nguyễn Phạm Thành Đạt",
    "cast": [
      "Nguyễn Hùng",
      "Võ Điền Gia Huy",
      "Ngọc Xuân",
      "Tiểu Vy",
      "Lãnh Thanh",
      "Huy Tít"
    ],
    "releaseDate": "2026-11-06",
    "durationMinutes": 99,
    "synopsis": "Ở một nông trại thập niên 1990, công thức sữa có khả năng phục hồi và trẻ hóa trở thành mục tiêu của nhóm công nhân muốn đổi đời. Kế hoạch lấy cắp công thức bắt đầu chệch hướng khi Trâu, người dẫn đầu nhóm, nảy sinh tình cảm với nhà nghiên cứu đã tạo ra nó.",
    "cinestarGenres": [
      "Hài",
      "Hành động",
      "Tâm lý"
    ]
  },
  "11111111-1111-4111-8111-111111111110": {
    "title": "Kiến lệ phiêu lưu ký",
    "country": "Khác",
    "language": "Lồng tiếng Việt",
    "director": "Sean Heuston",
    "cast": [],
    "releaseDate": "2026-11-20"
  }
};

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
  const { title, ...metadata } = credits[movie.id] ?? {};
  if (!movie.id?.startsWith("11111111-1111-4111-8111-1111111111")) return {};
  if (title !== movie.title) Object.keys(metadata).forEach((key) => delete metadata[key]);

  const trailer = trailers[Number(movie.id.slice(-2))];
  const url = movie.trailerUrl ?? movie.trailer_url;
  if (trailer && (!url || /^https:\/\/www\.youtube\.com\/watch\?v=example\d*$/.test(url))) {
    metadata.trailerUrl = 'https://www.youtube.com/watch?v=' + trailer[0];
    metadata.trailerTitle = trailer[1];
  }
  return metadata;
}

