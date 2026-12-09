import { useState } from 'react';
import { Minus, Plus, Popcorn } from 'lucide-react';
import { money } from '../lib/format';
function ComboImage({ image }) {
 const [failed, setFailed] = useState(false);
 return image && !failed
  ? <img src={image} alt="" width="300" height="180" loading="lazy" onError={() => setFailed(true)} />
  : <div className="combo-image-placeholder" aria-hidden="true"><Popcorn size={28} /></div>;
}
export default function ComboPicker({ menu, value, onChange, disabled }) {
 function change(id, quantity) { onChange([...value.filter((item) => item.comboId !== id), ...(quantity ? [{ comboId: id, quantity }] : [])]); }
 return <section className="combo-section"><h2 className="flex items-center gap-2"><Popcorn className="amber" />Combo bắp & nước</h2><p className="muted text-sm">Chọn thêm món yêu thích hoặc bỏ qua để tiếp tục.</p><div className="combo-grid">{menu.map((item) => { const quantity = value.find((v) => v.comboId === item.id)?.quantity || 0; return <article className="panel combo-card" key={item.id}><ComboImage key={item.image} image={item.image} /><h3>{item.name}</h3><p>{item.description}</p><div className="combo-bottom"><strong>{money(item.price)}</strong><div className="quantity-control" role="group" aria-label={`Số lượng ${item.name}`}><button type="button" disabled={disabled || !quantity} aria-label={`Giảm ${item.name}`} onClick={() => change(item.id, quantity - 1)}><Minus size={16} /></button><output aria-label={`Đã chọn ${item.name}`}>{quantity}</output><button type="button" disabled={disabled || quantity >= 10} aria-label={`Thêm ${item.name}`} onClick={() => change(item.id, quantity + 1)}><Plus size={16} /></button></div></div></article>; })}</div></section>;
}
