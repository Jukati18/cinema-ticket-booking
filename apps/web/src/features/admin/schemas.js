import { z } from 'zod';

export const cinemaSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Tên rạp tối thiểu 2 ký tự')
    .max(150, 'Tên rạp tối đa 150 ký tự'),
  address: z
    .string()
    .trim()
    .min(2, 'Địa chỉ tối thiểu 2 ký tự')
    .max(255, 'Địa chỉ tối đa 255 ký tự'),
  city: z
    .string()
    .trim()
    .min(2, 'Thành phố tối thiểu 2 ký tự')
    .max(100, 'Thành phố tối đa 100 ký tự'),
  status: z.enum(['active', 'inactive'], { error: 'Chọn trạng thái hoạt động' }),
});

export const ROOM_FORMATS = ['2D', '3D', 'IMAX'];

export const roomSchema = z.object({
  cinemaId: z.string().uuid('Chọn rạp chiếu'),
  name: z
    .string()
    .trim()
    .min(1, 'Nhập tên phòng chiếu')
    .max(100, 'Tên phòng chiếu tối đa 100 ký tự'),
  rowCount: z.coerce
    .number({ error: 'Số hàng phải là số nguyên từ 1 đến 20' })
    .int('Số hàng phải là số nguyên')
    .min(1, 'Tối thiểu 1 hàng')
    .max(20, 'Tối đa 20 hàng'),
  columnCount: z.coerce
    .number({ error: 'Số cột phải là số nguyên từ 1 đến 24' })
    .int('Số cột phải là số nguyên')
    .min(1, 'Tối thiểu 1 cột')
    .max(24, 'Tối đa 24 cột'),
  status: z.enum(['active', 'inactive'], { error: 'Chọn trạng thái phòng chiếu' }),
});

export const AGE_CLASSIFICATIONS = ['P', 'K', 'T13', 'T16', 'T18', 'C'];
export const MOVIE_API_STATUSES = ['active', 'inactive'];

export const MOVIE_API_STATUS_LABELS = {
  active: 'Đang phát hành',
  inactive: 'Ngừng chiếu (Đã kết thúc)',
};

const httpUrlSchema = z
  .string()
  .trim()
  .url('Liên kết phải bắt đầu bằng http:// hoặc https://')
  .max(500, 'Liên kết tối đa 500 ký tự')
  .refine((val) => val.startsWith('http://') || val.startsWith('https://'), {
    message: 'Liên kết phải bắt đầu bằng http:// hoặc https://',
  });

export const adminMovieSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Nhập tên phim')
    .max(200, 'Tên phim tối đa 200 ký tự'),
  synopsis: z.string().trim().max(2000, 'Mô tả tối đa 2000 ký tự').optional().default(''),
  durationMinutes: z.coerce
    .number({ error: 'Thời lượng phải là số nguyên dương' })
    .int('Thời lượng phải là số nguyên dương')
    .min(1, 'Thời lượng phải lớn hơn 0')
    .max(600, 'Thời lượng tối đa 600 phút'),
  ageClassification: z.enum(['', ...AGE_CLASSIFICATIONS]).optional().default(''),
  posterUrl: z
    .string()
    .trim()
    .max(500, 'Đường dẫn poster tối đa 500 ký tự')
    .refine(
      (val) => !val || val.startsWith('/') || val.startsWith('http://') || val.startsWith('https://'),
      'Poster phải là URL (http/https) hoặc đường dẫn bắt đầu bằng /',
    )
    .optional()
    .default(''),
  trailerUrl: z
    .string()
    .trim()
    .refine((val) => !val || httpUrlSchema.safeParse(val).success, {
      message: 'Trailer phải là URL bắt đầu bằng http:// hoặc https://',
    })
    .optional()
    .default(''),
  genreIds: z.preprocess(
    (value) => (Array.isArray(value) ? value.filter(Boolean) : value ? [value] : []),
    z.array(z.string().min(1)).max(20, 'Tối đa 20 thể loại'),
  ),
  status: z.enum(MOVIE_API_STATUSES, { error: 'Chọn trạng thái phim' }),
});

export const genreSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nhập tên thể loại')
    .max(80, 'Tên thể loại tối đa 80 ký tự'),
});

export const showtimeFormSchema = z.object({
  cinemaId: z.string().uuid('Chọn rạp chiếu'),
  auditoriumId: z.string().uuid('Chọn phòng chiếu'),
  movieId: z.string().uuid('Chọn phim'),
  format: z.enum(['2D', '3D', 'IMAX'], { error: 'Chọn định dạng chiếu' }),
  showDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Chọn ngày chiếu hợp lệ'),
  startClock: z.string().trim().regex(/^\d{2}:\d{2}$/, 'Chọn giờ bắt đầu hợp lệ'),
  status: z.enum(['scheduled', 'on_sale'], { error: 'Chọn trạng thái ban đầu' }),
});

export const checkInSchema = z.object({
  qrToken: z
    .string()
    .trim()
    .min(1, 'Nhập mã QR hoặc mã vé để kiểm tra')
    .max(512, 'Mã vé tối đa 512 ký tự')
    .refine((value) => !/[^!-~]/.test(value), 'Mã vé không được chứa khoảng trắng hoặc ký tự đặc biệt không hợp lệ'),
});

export const SEAT_TYPES = ['standard', 'vip', 'couple'];

export const ticketPriceSchema = z.object({
  format: z.enum(['2D', '3D', 'IMAX'], { error: 'Chọn định dạng chiếu' }),
  seatType: z.enum(SEAT_TYPES, { error: 'Chọn loại ghế' }),
  priceAmount: z.coerce
    .number({ error: 'Giá vé phải là số nguyên không âm' })
    .int('Giá vé phải là số nguyên')
    .min(0, 'Giá vé không được âm')
    .max(10_000_000, 'Giá vé tối đa 10.000.000 ₫'),
  status: z.enum(['active', 'inactive'], { error: 'Chọn trạng thái' }),
});

export const comboSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Tên combo tối thiểu 2 ký tự')
    .max(150, 'Tên combo tối đa 150 ký tự'),
  description: z.string().trim().max(500, 'Mô tả tối đa 500 ký tự').optional().default(''),
  priceAmount: z.coerce
    .number({ error: 'Giá combo phải là số nguyên không âm' })
    .int('Giá combo phải là số nguyên')
    .min(0, 'Giá combo không được âm')
    .max(10_000_000, 'Giá combo tối đa 10.000.000 ₫'),
  status: z.enum(['active', 'inactive'], { error: 'Chọn trạng thái' }),
});

export const USER_ROLES = ['customer', 'staff', 'manager', 'admin'];

export const userRoleSchema = z
  .object({
    role: z.enum(USER_ROLES, { error: 'Chọn vai trò' }),
    cinemaId: z.string().optional().default(''),
    status: z.enum(['active', 'locked'], { error: 'Chọn trạng thái tài khoản' }),
  })
  .superRefine((data, ctx) => {
    if (['staff', 'manager'].includes(data.role) && !data.cinemaId) {
      ctx.addIssue({
        code: 'custom',
        path: ['cinemaId'],
        message: 'Chọn rạp phụ trách cho nhân viên hoặc quản lý',
      });
    }
  });

export const bookingLookupSchema = z.object({
  bookingCode: z
    .string()
    .trim()
    .min(4, 'Nhập mã đặt chỗ hợp lệ')
    .max(20, 'Mã đặt chỗ tối đa 20 ký tự'),
  email: z.string().trim().email('Nhập email khách hàng hợp lệ'),
});
