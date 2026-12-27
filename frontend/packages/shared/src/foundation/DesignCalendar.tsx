// The calendar of DatePicker and DateRangePicker (app-foundation registry module `design`),
// loaded lazily by Design.tsx (React.lazy), so RAC's calendar is not in an app's first bundle: the
// grid, its keyboard and its screen reader texts come from React Aria Components, the look from
// design.css. Registry-owned: do not edit in an application; `frontend-registry check` fails on
// any change.
import {
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  Heading,
  RangeCalendar,
} from 'react-aria-components';
import type { CalendarDate } from '@internationalized/date';
import { Icon } from './Design';

function Head() {
  return (
    <header className="ds-calendar__head">
      <Heading className="ds-calendar__title" />
      <div className="ds-calendar__nav">
        <AriaButton slot="previous" className="ds-calendar__step"><Icon name="chevL" /></AriaButton>
        <AriaButton slot="next" className="ds-calendar__step"><Icon name="chevR" /></AriaButton>
      </div>
    </header>
  );
}

function Grid() {
  return (
    <CalendarGrid className="ds-calendar__grid" weekdayStyle="short">
      <CalendarGridHeader>{(day) => <CalendarHeaderCell className="ds-calendar__wd">{day}</CalendarHeaderCell>}</CalendarGridHeader>
      <CalendarGridBody>{(date) => <CalendarCell date={date} className="ds-calendar__cell" />}</CalendarGridBody>
    </CalendarGrid>
  );
}

export interface CalendarPanelProps {
  /** A period (RangeCalendar) instead of one day. */
  range?: boolean;
  /** The chosen day, or the period with `range`. */
  value: CalendarDate | { start: CalendarDate; end: CalendarDate } | null;
  /** A day picked, or a period (start and end tapped). */
  onChange: (value: CalendarDate | { start: CalendarDate; end: CalendarDate }) => void;
  minValue?: CalendarDate | null;
  maxValue?: CalendarDate | null;
  /** Quick picks under the grid (already limited to min and max by the picker). */
  quick: readonly { label: string; onPick: () => void }[];
  /** The quick picks' group name ("Schnellwahl"). */
  quickLabel: string;
}

/** The month grid with paging and the quick picks; in the picker's Sheet or popover. */
export default function CalendarPanel({ range, value, onChange, minValue, maxValue, quick, quickLabel }: CalendarPanelProps) {
  const bounds = { minValue: minValue ?? undefined, maxValue: maxValue ?? undefined };
  return (
    <div className="ds-calpanel">
      {range ? (
        <RangeCalendar className="ds-calendar ds-calendar--range" autoFocus {...bounds}
          value={value && 'start' in value ? value : null} onChange={(r) => { if (r) onChange({ start: r.start as CalendarDate, end: r.end as CalendarDate }); }}><Head /><Grid /></RangeCalendar>
      ) : (
        <Calendar className="ds-calendar" autoFocus {...bounds}
          value={value && !('start' in value) ? value : null} onChange={(d) => onChange(d as CalendarDate)}><Head /><Grid /></Calendar>
      )}
      {quick.length > 0 && (
        <div className="ds-calendar__quick" role="group" aria-label={quickLabel}>
          {quick.map((q) => <button key={q.label} type="button" className="ds-calendar__chip" onClick={q.onPick}>{q.label}</button>)}
        </div>
      )}
    </div>
  );
}
