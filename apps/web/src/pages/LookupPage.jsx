import { errorText } from '../lib/api-errors';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router';
import { Ticket, Search, ShieldCheck, Mail, CircleHelp } from 'lucide-react';
import { cinemaApi, isMock } from '../lib/cinema-api';
import { contactSchema } from '../features/booking/schema';
import { Button } from '../components/ui/button';

const schema = z.object({ reference: z.string().trim().min(3, 'Nhập mã đặt chỗ từ 3 ký tự').max(64, 'Mã đặt chỗ tối đa 64 ký tự').transform((value) => value.toUpperCase()), email: contactSchema.shape.email });
export function Component() {
 const navigate = useNavigate(); const [error, setError] = useState(''); const [result,setResult]=useState(null); const [cancelling,setCancelling]=useState(false); const cancellation=useRef(null);
 const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { reference: '', email: '' } });
 async function lookup(values) {
  setError('');setResult(null);cancellation.current=null;
  try { const booking=await cinemaApi.lookupBooking(values); cancellation.current={values,key:crypto.randomUUID()};setResult(booking); }
  catch (e) { setError(errorText(e)); }
 }
 async function cancelTicket(){
  if(!cancellation.current||cancelling||!window.confirm('Bạn xác nhận hủy vé này?'))return;
  setCancelling(true);setError('');
  try {const {values,key}=cancellation.current;const updated=await cinemaApi.cancelGuestBooking(values,key);setResult(current=>({...current,...updated,canCancel:false}));}
  catch(error){setError(errorText(error));}
  finally{setCancelling(false);}
 }
 return <><div className="ticket-tabs"><Link to="/movies">Phim & lịch chiếu</Link><span className="flex items-center gap-2"><Search size={17} />Tra cứu vé</span></div><section className="panel lookup-panel"><div className="lookup-heading"><span className="badge blue"><Search size={16} />CỔNG TRA CỨU VÉ TRỰC TUYẾN</span><h1>Tra cứu thông tin đặt vé</h1><p className="muted">Nhập mã đặt chỗ và email đã dùng khi đặt vé để xem lại thông tin.</p></div><form onSubmit={handleSubmit(lookup)} noValidate><div className="lookup-fields"><div className="field"><label htmlFor="reference">Mã đặt chỗ <span aria-hidden="true">*</span></label><div className="input-icon"><Ticket size={18} /><input id="reference" placeholder="VD: CB7K3M9P" autoComplete="off" maxLength={64} spellCheck={false} required {...register('reference')} aria-invalid={!!errors.reference} aria-describedby={errors.reference ? 'reference-error' : undefined} /></div>{errors.reference && <p id="reference-error" className="field-error">{errors.reference.message}</p>}</div><div className="field"><label htmlFor="lookup-email">Email đặt vé <span aria-hidden="true">*</span></label><div className="input-icon"><Mail size={18} /><input id="lookup-email" type="email" autoComplete="email" placeholder="VD: an@example.com" required {...register('email')} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'lookup-email-error' : undefined} /></div>{errors.email && <p id="lookup-email-error" className="field-error">{errors.email.message}</p>}</div></div>{error && <p className="error" role="alert">{error}</p>}<div className="lookup-actions"><span className="muted flex items-center gap-2 text-xs"><ShieldCheck size={18} className="cyan shrink-0" />Cần khớp cả mã đặt chỗ và email</span><Button type="submit" disabled={isSubmitting||cancelling}><Search size={17} />{isSubmitting ? 'Đang tra cứu…' : 'Tra cứu vé ngay'}</Button></div></form>{result&&<section aria-label="Kết quả tra cứu" className="panel"><h2>{result.movie.title}</h2><p>{result.reference} · {result.status==='cancelled'?'Đã hủy':'Đã xác nhận'}</p><div className="actions"><Button onClick={()=>navigate(`/bookings/${encodeURIComponent(result.reference)}/result`,{state:{lookup:result}})}>Xem chi tiết</Button>{result.canCancel&&<Button variant="outline" disabled={cancelling} onClick={cancelTicket}>{cancelling?'Đang hủy vé…':'Hủy vé'}</Button>}</div></section>}{isMock && <p className="notice">Bản chạy thử chỉ tìm được vé đã đặt trong cùng tab trình duyệt này. Hãy dùng mã đặt chỗ và email bạn vừa nhập khi đặt vé; không có vé thật hoặc email thật.</p>}<div className="lookup-help"><div><h2><CircleHelp size={18} className="cyan" />Chưa có mã đặt chỗ?</h2><p>Hoàn tất một lượt đặt vé để nhận mã ở trang kết quả.</p><Link to="/movies">Chọn phim & đặt vé →</Link></div><div><h2><Mail size={18} className="amber" />Không tìm thấy vé?</h2><p>Kiểm tra lại mã và email. Trong bản demo, dữ liệu thuộc phiên của từng tab và chưa được lưu trên máy chủ.</p></div></div></section></>;
}
