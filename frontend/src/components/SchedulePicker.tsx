
interface Props {
  value: string;
  onChange: (value: string) => void;
}

export default function SchedulePicker({
  value,
  onChange
}: Props) {
  const minimum = new Date(Date.now() + 60 * 1000);
  const minValue = new Date(
    minimum.getTime() - minimum.getTimezoneOffset() * 60000
  )
    .toISOString()
    .slice(0, 16);

  return (
    <div className="form-group">
      <label htmlFor="scheduledAt">Publishing Date & Time *</label>

      <input
        id="scheduledAt"
        type="datetime-local"
        min={minValue}
        value={value}
        onChange={event => onChange(event.target.value)}
        required
      />

      <span className="helper-text">
        Select a future date and time for scheduling.
      </span>
    </div>
  );
}
