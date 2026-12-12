import { Check, ChevronDown } from 'lucide-react';

export default function QuickBookingSelect({ label, value, options, onChange, showEmptySelection = false }) {
  const selected = (value || showEmptySelection) ? options.find(([id]) => id === value)?.[1] : undefined;

  if (!options.length) {
    return <button type="button" className="quick-booking-trigger" disabled>{label}<ChevronDown size={16} /></button>;
  }

  return <details className="quick-booking-select" name="quick-booking-fields"
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}
    onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary').focus();
    }}>
    <summary className="quick-booking-trigger" aria-label={selected ? label + ', ' + selected : label}>
      <span>{selected || label}</span><ChevronDown size={16} aria-hidden="true" />
    </summary>
    <ul className="quick-booking-options">
      {options.map(([id, text]) => <li key={id}>
        <button type="button" aria-pressed={value === id} onClick={event => {
          const dropdown = event.currentTarget.closest('details');
          dropdown.open = false;
          dropdown.querySelector('summary').focus();
          onChange(id);
        }}>
          <span>{text}</span>{value === id && <Check size={16} aria-hidden="true" />}
        </button>
      </li>)}
    </ul>
  </details>;
}
