export const timeSlots=[['','Cả ngày'],['morning','Buổi sáng (trước 12h)'],['afternoon','Buổi chiều (12–17h)'],['evening','Buổi tối (17–22h)'],['night','Suất khuya (từ 22h)']];
const vietnamDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
const vietnamTimeFormatter = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false });
export const vietnamDate = value => vietnamDateFormatter.format(new Date(value));
export const vietnamTime = value => vietnamTimeFormatter.format(new Date(value));
export function pageNumber(value,fallback=1){return /^\d+$/.test(value||'')&&Number(value)>0?Number(value):fallback;}
export function changeFilters(params,changes){const next=new URLSearchParams(params);for(const[key,value]of Object.entries(changes))value?next.set(key,String(value)):next.delete(key);if(!Object.hasOwn(changes,'page'))next.delete('page');return next;}
