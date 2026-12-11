import { Minus, Plus, Popcorn } from 'lucide-react';
import { money } from '../lib/format';

const fallbackImage = '/stitch/combo-cheese.jpg';

export default function ComboPicker({ menu, value, onChange, disabled }) {
  function change(id, quantity) {
    onChange([...value.filter(item => item.comboId !== id), ...(quantity ? [{ comboId: id, quantity }] : [])]);
  }

  return <section className="combo-section">
    <h2 className="flex items-center gap-2"><Popcorn className="amber" />Combo bắp & nước</h2>
    <div className="combo-grid">
      {menu.map(item => {
        const quantity = value.find(entry => entry.comboId === item.id)?.quantity ?? 0;
        return <article className="panel combo-card" key={item.id}>
          <img src={item.image || fallbackImage} alt="" width="160" height="200" loading="lazy"
            onError={event => {
              const image = event.currentTarget;
              if (image.getAttribute('src') !== fallbackImage) image.src = fallbackImage;
            }} />
          <div className="combo-card-details">
            <h3>{item.name}</h3>
            {item.description && <p>{item.description}</p>}
            <div className="combo-bottom">
              <strong>{money(item.price)}</strong>
              <div className="quantity-control" role="group" aria-label={`Số lượng ${item.name}`}>
                <button type="button" disabled={disabled || !quantity} aria-label={`Giảm ${item.name}`}
                  onClick={() => change(item.id, quantity - 1)}><Minus size={16} /></button>
                <output aria-label={`Đã chọn ${item.name}`}>{quantity}</output>
                <button type="button" disabled={disabled || quantity >= 10} aria-label={`Thêm ${item.name}`}
                  onClick={() => change(item.id, quantity + 1)}><Plus size={16} /></button>
              </div>
            </div>
          </div>
        </article>;
      })}
    </div>
  </section>;
}
