// Form controls on React Aria Components (app-foundation registry module `design`): checkbox and
// radio rows, DateField, DatePicker, DateRangePicker and ComboField. Behaviour from RAC (keyboard,
// segments, list box, screen reader texts, built-in date checks), the look from design.css (tokens
// only). A file of its own, so RAC is loaded with the pages that use these controls, not in an
// app's first bundle; the calendar itself loads later still (DesignCalendar.tsx, React.lazy).
// AmountField, NumberField, Form, FieldShell and the words (FormText) are in Design.tsx.
// Registry-owned: do not edit in an application; `frontend-registry check` fails on any change.
import { Fragment, Suspense, lazy, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import {
  Autocomplete as AriaAutocomplete,
  Button as AriaButton,
  Checkbox as AriaCheckbox,
  CheckboxGroup as AriaCheckboxGroup,
  ComboBox as AriaComboBox,
  DateField as AriaDateField,
  DateInput,
  DateSegment,
  Dialog as AriaDialog,
  FieldError as AriaFieldError,
  Group as AriaGroup,
  Header as AriaHeader,
  I18nProvider,
  Input as AriaInput,
  Label as AriaLabel,
  ListBox as AriaListBox,
  ListBoxItem as AriaListBoxItem,
  ListBoxSection as AriaListBoxSection,
  Popover as AriaPopover,
  Radio as AriaRadio,
  RadioGroup as AriaRadioGroup,
  SearchField as AriaSearchField,
  Text as AriaText,
  useFilter,
} from 'react-aria-components';
import { getLocalTimeZone, parseDate, today as todayDate, type CalendarDate } from '@internationalized/date';
import {
  FieldMessage, FieldShell, Icon, IconChip, Sheet, popoverGap, shown, useFieldError, useFormReset, useFormText, usePhonePicker,
  type ChipColor, type FieldFrame, type FormText, type IconLike,
} from './Design';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

// RAC's usePress adds a <style id="react-aria-pressable-style"> once per document. An app with a
// strict CSP (style-src 'self') refuses it and logs an error. The rule is in components.css; an
// element with that id tells RAC it is there. (The iOS scroll lock of a modal popover still adds
// its own <style>: MIGRATING v1.37.0 gives the CSP hash.)
/** Where a popover goes: into the open modal <dialog> around its field (a Sheet), else React
 *  Aria's default, the body. A modal dialog sits in the top layer, so a popover in the body would
 *  be drawn under it and could not be clicked. */
const portalOf = (el: Element | null | undefined): Element | undefined => el?.closest('dialog') ?? undefined;

const PRESS_STYLE = 'react-aria-pressable-style';
if (typeof document !== 'undefined' && !document.getElementById(PRESS_STYLE)) {
  const mark = document.createElement('meta');
  mark.id = PRESS_STYLE;
  document.head.append(mark);
}

// ---------------------------------------------------------------- Checkbox and radio rows

function CheckMark() {
  return (
    <span className="ds-checkfield__box" aria-hidden="true">
      <svg viewBox="0 0 18 18"><polyline points="3.5 9.5 7.5 13 14.5 5" /></svg>
    </span>
  );
}

export interface CheckboxFieldProps {
  /** The row's title (the checkbox's name). */
  label: ReactNode;
  /** A muted line under the title. */
  subtitle?: ReactNode;
  /** Whether the box is checked (controlled). */
  checked: boolean;
  /** Called with the new state when the row is tapped or Space pressed. */
  onChange: (checked: boolean) => void;
  /** A sentence under the row that helps to decide. */
  help?: ReactNode;
  /** The error under the row; it replaces the help and marks the checkbox invalid. */
  error?: ReactNode;
  /** The form field's name; a Form's errors for this name show as the error. */
  name?: string;
  /** The value sent with the form while checked (default "on"). */
  value?: string;
  /** Greys the row out and ignores taps. */
  disabled?: boolean;
  id?: string;
  className?: string;
}

/** One checkbox as an iOS row (a confirmation, one option): the whole row is the target, the 24 px
 *  box at the start, never struck through (that is a done task: `Row check`). */
export function CheckboxField({ label, subtitle, checked, onChange, help, error: ownError, name, value, disabled, id, className }: CheckboxFieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const error = useFieldError(name, ownError);
  return (
    <div className={cx('ds-field ds-checkfield', className)} data-keyboard-reveal="" data-invalid={shown(error) ? '' : undefined}>
      <div className="ds-choicelist">
        <AriaCheckbox id={fid} className="ds-choicerow ds-checkfield__row" isSelected={checked} onChange={onChange} name={name} value={value} isDisabled={disabled}
          isInvalid={shown(error) || undefined} validationBehavior="aria" aria-describedby={shown(error) ? `${fid}-error` : help != null ? `${fid}-help` : undefined}>
          <CheckMark />
          <span className="ds-choicerow__text">
            <span className="ds-choicerow__title">{label}</span>
            {subtitle != null && <span className="ds-choicerow__sub">{subtitle}</span>}
          </span>
        </AriaCheckbox>
      </div>
      <FieldMessage id={fid} help={help} error={error} />
    </div>
  );
}

export interface ChoiceOption { value: string; label: ReactNode; subtitle?: ReactNode; disabled?: boolean }

export interface CheckboxGroupFieldProps {
  /** The question above the rows (the group's accessible name). */
  label: ReactNode;
  /** The options, one row each, in this order. */
  options: readonly ChoiceOption[];
  /** The values of the checked options (controlled). */
  value: readonly string[];
  /** Called with the checked values, in the options' order. */
  onChange: (value: string[]) => void;
  /** A sentence under the rows that helps to choose. */
  help?: ReactNode;
  /** The error under the rows; it replaces the help and marks the group invalid. */
  error?: ReactNode;
  /** The form field's name (sent with the form); a Form's errors for this name show as the error. */
  name?: string;
  /** Hides the label visually; it stays the group's accessible name. */
  hideLabel?: boolean;
  id?: string;
  className?: string;
}

/** Several on/off options of one question as rows in one box; `value` is the checked ones in the
 *  options' order. Space toggles, Tab moves on. */
export function CheckboxGroupField({ label, options, value, onChange, help, error: ownError, name, hideLabel, id, className }: CheckboxGroupFieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const error = useFieldError(name, ownError);
  return (
    <AriaCheckboxGroup id={fid} className={cx('ds-field ds-checkfield', hideLabel && 'ds-field--hidelabel', className)} data-keyboard-reveal="" value={[...value]} name={name}
      onChange={(next) => onChange(options.map((o) => o.value).filter((v) => next.includes(v)))}
      isInvalid={shown(error) || undefined} validationBehavior="aria" aria-describedby={shown(error) ? `${fid}-error` : help != null ? `${fid}-help` : undefined}>
      <AriaLabel className="ds-field__label">{label}</AriaLabel>
      <div className="ds-choicelist">
        {options.map((o) => (
          <AriaCheckbox key={o.value} value={o.value} isDisabled={o.disabled} className="ds-choicerow ds-checkfield__row">
            <CheckMark />
            <span className="ds-choicerow__text">
              <span className="ds-choicerow__title">{o.label}</span>
              {o.subtitle != null && <span className="ds-choicerow__sub">{o.subtitle}</span>}
            </span>
          </AriaCheckbox>
        ))}
      </div>
      <FieldMessage id={fid} help={help} error={error} />
    </AriaCheckboxGroup>
  );
}

export interface RadioOption extends ChoiceOption {
  /** A mark before the title (an IconChip). */
  lead?: ReactNode;
  /** A value at the end (a balance). */
  end?: ReactNode;
}

export interface RadioGroupFieldProps {
  /** The question above the rows (the group's accessible name). */
  label: ReactNode;
  /** The options, one row each, in this order. */
  options: readonly RadioOption[];
  /** The chosen option's value, null while none is chosen (controlled). */
  value: string | null;
  /** Called with the value of the option chosen (tap, arrow keys). */
  onChange: (value: string) => void;
  /** A sentence under the rows that helps to choose. */
  help?: ReactNode;
  /** The error under the rows; it replaces the help and marks the group invalid. */
  error?: ReactNode;
  /** The form field's name (sent with the form); a Form's errors for this name show as the error. */
  name?: string;
  /** Hides the label visually; it stays the group's accessible name. */
  hideLabel?: boolean;
  id?: string;
  className?: string;
}

/** One of a few options as an iOS list: rows, the check at the end of the chosen one; arrow keys
 *  move and choose, Tab leaves the group. For two or three short words a `Segment`, for many a
 *  `ComboField`. */
export function RadioGroupField({ label, options, value, onChange, help, error: ownError, name, hideLabel, id, className }: RadioGroupFieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const error = useFieldError(name, ownError);
  return (
    <AriaRadioGroup id={fid} className={cx('ds-field ds-radiofield', hideLabel && 'ds-field--hidelabel', className)} data-keyboard-reveal="" value={value} onChange={onChange} name={name}
      isInvalid={shown(error) || undefined} validationBehavior="aria" aria-describedby={shown(error) ? `${fid}-error` : help != null ? `${fid}-help` : undefined}>
      <AriaLabel className="ds-field__label">{label}</AriaLabel>
      <div className="ds-choicelist">
        {options.map((o) => (
          <AriaRadio key={o.value} value={o.value} isDisabled={o.disabled} className="ds-choicerow ds-radiofield__row" data-lead={o.lead != null ? '' : undefined}>
            {o.lead}
            <span className="ds-choicerow__text">
              <span className="ds-choicerow__title">{o.label}</span>
              {o.subtitle != null && <span className="ds-choicerow__sub">{o.subtitle}</span>}
            </span>
            {o.end != null && <span className="ds-choicerow__end">{o.end}</span>}
            <Icon name="check" className="ds-radiofield__check" />
          </AriaRadio>
        ))}
      </div>
      <FieldMessage id={fid} help={help} error={error} />
    </AriaRadioGroup>
  );
}

// ---------------------------------------------------------------- Dates

/** An ISO date ("2026-12-06") as RAC's CalendarDate, null when empty or not a date. */
function toCalendar(iso: string | null | undefined): CalendarDate | null {
  if (!iso) return null;
  try { return parseDate(iso); } catch { return null; }
}

/** The calendar panel (Calendar, RangeCalendar, quick picks) loads when a picker is first opened or
 *  its field focused: it is not in an app's first bundle. */
const loadCalendar = () => import('./DesignCalendar');
const CalendarPanel = lazy(loadCalendar);

export type QuickPick = 'today' | 'yesterday' | 'tomorrow' | 'monthStart' | 'monthEnd';
export type QuickRange = 'thisMonth' | 'lastMonth' | 'thisYear';

/** Quick picks that lie inside min and max (Monatsende with max today is not offered). */
function quickDates(picks: readonly QuickPick[], t: FormText, min: CalendarDate | null, max: CalendarDate | null): { label: string; value: CalendarDate }[] {
  const now = todayDate(getLocalTimeZone());
  const at: Record<QuickPick, () => CalendarDate> = {
    today: () => now,
    yesterday: () => now.subtract({ days: 1 }),
    tomorrow: () => now.add({ days: 1 }),
    monthStart: () => now.set({ day: 1 }),
    monthEnd: () => now.set({ day: now.calendar.getDaysInMonth(now) }),
  };
  return picks.map((p) => ({ label: t[p], value: at[p]() })).filter((q) => (!min || q.value.compare(min) >= 0) && (!max || q.value.compare(max) <= 0));
}

function quickRanges(picks: readonly QuickRange[], t: FormText, min: CalendarDate | null, max: CalendarDate | null): { label: string; value: { start: CalendarDate; end: CalendarDate } }[] {
  const now = todayDate(getLocalTimeZone());
  const first = now.set({ day: 1 });
  const at: Record<QuickRange, () => { start: CalendarDate; end: CalendarDate }> = {
    thisMonth: () => ({ start: first, end: first.add({ months: 1 }).subtract({ days: 1 }) }),
    lastMonth: () => ({ start: first.subtract({ months: 1 }), end: first.subtract({ days: 1 }) }),
    thisYear: () => ({ start: now.set({ month: 1, day: 1 }), end: now.set({ month: 12, day: 31 }) }),
  };
  return picks.map((p) => ({ label: t[p], value: at[p]() })).filter((q) => (!min || q.value.start.compare(min) >= 0) && (!max || q.value.end.compare(max) <= 0));
}

function shortDate(d: CalendarDate, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(d.year, d.month - 1, d.day)));
}

/** The words for RAC's built-in date checks (its own are de-DE "Der Wert muss … sein"). */
function dateError(v: { validationDetails: ValidityState }, t: FormText, min: CalendarDate | null, max: CalendarDate | null, locale: string, reversed: boolean): string {
  const d = v.validationDetails;
  if (reversed) return t.dateOrder;
  if (d.rangeUnderflow && min) return t.dateMin(shortDate(min, locale));
  if (d.rangeOverflow && max) return t.dateMax(shortDate(max, locale));
  return t.dateUnavailable;
}

export interface DateFieldProps extends FieldFrame {
  /** An ISO date ("2026-12-06"), null while empty or incomplete. */
  value: string | null;
  /** Called with the ISO date once it is complete, null when the field is cleared. */
  onChange: (value: string | null) => void;
  /** The earliest and latest date (ISO); a typed date outside is an error at once (RAC's check,
   *  the module's words), the calendar greys those days, quick picks outside are not offered. */
  min?: string;
  /** The latest date (ISO); a later date is an error, the calendar greys those days. */
  max?: string;
  /** The form field's name: one hidden input with the ISO date (RAC's autofill input gets none). */
  name?: string;
  id?: string;
  /** Greys the field out: no typing, the calendar button is off. */
  disabled?: boolean;
  /** Locale of the segments (default de-CH: TT.MM.JJJJ). */
  locale?: string;
  /** Overrides of the module's words for this field (calendar button, quick picks, date errors); the rest from FormTextProvider. */
  text?: Partial<FormText>;
}

export interface DatePickerProps extends DateFieldProps {
  /** Quick picks under the calendar; only those within min and max. Default: today and yesterday
   *  for a date that has happened (a booking), today, tomorrow and the month's end once `min` is
   *  today or later (a due date). `[]` for none: a date years ahead (Zinsbindung bis) has no near pick. */
  quick?: readonly QuickPick[];
}

/** Open, close and the way back of a picker's calendar: the Sheet on a phone, a popover at the
 *  field from 744; Alt+↓ in the field opens it; the focus returns to the calendar button. */
function usePickerOpen() {
  const phone = usePhonePicker();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const close = () => {
    setOpen(false);
    // A mouse click in Safari never focuses a button: the popover's own way back would land on <body>
    requestAnimationFrame(() => { const a = document.activeElement; if (!a || a === document.body) button.current?.focus({ preventScroll: true }); });
  };
  const keys = (e: ReactKeyboardEvent) => { if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); void loadCalendar(); setOpen(true); } };
  return { phone, open, setOpen, close, button, group, keys };
}

function CalendarLayer({ p, label, subtitle, t, children }: { p: ReturnType<typeof usePickerOpen>; label: ReactNode; subtitle?: ReactNode; t: FormText; children: ReactNode }) {
  const panel = <Suspense fallback={<div className="ds-calendar ds-calendar--loading" />}>{children}</Suspense>;
  if (p.phone) {
    return (
      <Sheet open={p.open} onClose={p.close} title={label} subtitle={subtitle} closeLabel={t.close} className="ds-calsheet" returnFocus={p.button}>
        {p.open && panel}
      </Sheet>
    );
  }
  return (
    <AriaPopover className="ds-calpop" placement="bottom start" offset={popoverGap()} triggerRef={p.group} UNSTABLE_portalContainer={portalOf(p.group.current)} isOpen={p.open} onOpenChange={(o) => (o ? p.setOpen(true) : p.close())}>
      <AriaDialog className="ds-calpop__dialog" aria-label={typeof label === 'string' ? label : t.calendar}>{panel}</AriaDialog>
    </AriaPopover>
  );
}

/** The shared frame of DateField and DatePicker: RAC's DateField (segments, min/max), the calendar
 *  lazily. */
function SingleDate({ picker, label, help, error: ownError, className, value, onChange, min, max, name, id, disabled, locale = 'de-CH', quick, text: words }: DatePickerProps & { picker: boolean }) {
  const t = useFormText(words);
  const auto = useId();
  const fid = id ?? auto;
  const p = usePickerOpen();
  const minDate = toCalendar(min);
  const maxDate = toCalendar(max);
  const error = useFieldError(name, ownError);
  const current = toCalendar(value);
  const pick = (d: CalendarDate) => { onChange(d.toString()); p.close(); };
  // A field whose earliest day is today or later asks about the future: no past picks by default
  const future = minDate != null && minDate.compare(todayDate(getLocalTimeZone())) >= 0;
  const quicks = quickDates(quick ?? (future ? ['today', 'tomorrow', 'monthEnd'] : ['today', 'yesterday']), t, minDate, maxDate);
  return (
    <I18nProvider locale={locale}>
      <AriaDateField id={fid} data-keyboard-reveal="" className={cx('ds-field ds-datefield', className)}
        value={current} onChange={(d) => onChange(d ? d.toString().slice(0, 10) : null)}
        minValue={minDate ?? undefined} maxValue={maxDate ?? undefined} isDisabled={disabled}
        isInvalid={shown(error) ? true : undefined} validationBehavior="aria" granularity="day" shouldForceLeadingZeros
        onFocus={picker ? () => { void loadCalendar(); } : undefined}>
        <AriaLabel className="ds-field__label">{label}</AriaLabel>
        <AriaGroup ref={p.group} className="ds-datefield__group" onKeyDown={picker ? p.keys : undefined} onPointerEnter={picker ? () => { void loadCalendar(); } : undefined}>
          <DateInput className="ds-datefield__input">{(segment) => <DateSegment segment={segment} className="ds-datefield__seg" />}</DateInput>
          {picker && (
            <AriaButton ref={p.button} className="ds-datefield__btn" aria-label={t.calendar} aria-haspopup="dialog" aria-expanded={p.open} isDisabled={disabled}
              onPress={() => { void loadCalendar(); p.setOpen(true); }}>
              <Icon name="calendar" />
            </AriaButton>
          )}
        </AriaGroup>
        {name && <input type="hidden" name={name} value={value ?? ''} />}
        {help != null && <AriaText slot="description" className="ds-field__help">{help}</AriaText>}
        <AriaFieldError className="ds-field__error">{(v) => <><Icon name="alert" />{shown(error) ? error : dateError(v, t, minDate, maxDate, locale, false)}</>}</AriaFieldError>
      </AriaDateField>
      {picker && (
        <CalendarLayer p={p} label={label} t={t}>
          <CalendarPanel value={current} onChange={(d) => pick(d as CalendarDate)} minValue={minDate} maxValue={maxDate}
            quick={quicks.map((q) => ({ label: q.label, onPick: () => pick(q.value) }))} quickLabel={t.quickPicks} />
        </CalendarLayer>
      )}
    </I18nProvider>
  );
}

/** A date typed in segments (TT.MM.JJJJ, the digit keypad per segment; ↑/↓ step), no calendar:
 *  a birthday, a date far back. RAC checks `min`/`max` as it is typed. */
export function DateField(props: DateFieldProps) {
  return <SingleDate {...props} picker={false} />;
}

/** A date typed in segments or picked: on a phone the calendar opens in the module's Sheet, from
 *  744 in a popover at the field; the focus returns to the calendar button on close. The calendar
 *  loads lazily (not in the first bundle; it is fetched when the field is focused or pointed at). */
export function DatePicker(props: DatePickerProps) {
  return <SingleDate {...props} picker />;
}

export interface DateRangeValue { start: string; end: string }

export interface DateRangePickerProps extends FieldFrame {
  /** ISO start and end, null while empty or incomplete. */
  value: DateRangeValue | null;
  /** Called with start and end once both are complete, null when cleared. */
  onChange: (value: DateRangeValue | null) => void;
  /** The earliest date (ISO); a start or end before it is an error, the calendar greys those days. */
  min?: string;
  /** The latest date (ISO); a start or end after it is an error, the calendar greys those days. */
  max?: string;
  /** Quick picks (default this month, last month, this year); only those within min and max. */
  quick?: readonly QuickRange[];
  /** Form field names of the two hidden inputs (ISO dates). */
  startName?: string;
  /** Form field name of the hidden input with the end date (ISO). */
  endName?: string;
  /** The name a Form's errors use for this field. */
  name?: string;
  id?: string;
  /** Greys the field out: no typing, the calendar button is off. */
  disabled?: boolean;
  /** Locale of the segments (default de-CH: TT.MM.JJJJ). */
  locale?: string;
  /** Overrides of the module's words for this field (calendar button, quick picks, date errors); the rest from FormTextProvider. */
  text?: Partial<FormText>;
}

/** A period from–to, typed (two date fields in one frame) or picked in one calendar (tap the start,
 *  then the end). Before `min`, after `max` and an end before the start are errors at once. */
export function DateRangePicker({ label, help, error: ownError, className, value, onChange, min, max, quick = ['thisMonth', 'lastMonth', 'thisYear'], startName, endName, name, id, disabled, locale = 'de-CH', text: words }: DateRangePickerProps) {
  const t = useFormText(words);
  const auto = useId();
  const fid = id ?? auto;
  const p = usePickerOpen();
  const minDate = toCalendar(min);
  const maxDate = toCalendar(max);
  const ownErr = useFieldError(name, ownError);
  // The two ends as typed: a start without an end yet is no period for the app (null)
  const [draft, setDraft] = useState<{ start: CalendarDate | null; end: CalendarDate | null }>(() => ({ start: toCalendar(value?.start), end: toCalendar(value?.end) }));
  const last = useRef(value);
  if (last.current !== value && (last.current?.start !== value?.start || last.current?.end !== value?.end)) {
    last.current = value;
    const same = value ? draft.start?.toString() === value.start && draft.end?.toString() === value.end : !(draft.start && draft.end);
    if (!same) setDraft({ start: toCalendar(value?.start), end: toCalendar(value?.end) });
  }
  const valueNow = useRef(value);
  valueNow.current = value;
  useFormReset(p.group, () => setDraft({ start: toCalendar(valueNow.current?.start), end: toCalendar(valueNow.current?.end) }));
  const put = (next: { start: CalendarDate | null; end: CalendarDate | null }) => {
    setDraft(next);
    // A reversed period is no period for the app (null), only the field shows why
    const v = next.start && next.end && next.end.compare(next.start) >= 0 ? { start: next.start.toString(), end: next.end.toString() } : null;
    last.current = v;
    if (v?.start !== value?.start || v?.end !== value?.end) onChange(v);
  };
  const out = (d: CalendarDate | null) => !!d && ((!!minDate && d.compare(minDate) < 0) || (!!maxDate && d.compare(maxDate) > 0));
  const reversed = !!draft.start && !!draft.end && draft.end.compare(draft.start) < 0;
  const own = reversed ? t.dateOrder
    : draft.start && minDate && draft.start.compare(minDate) < 0 ? t.dateMin(shortDate(minDate, locale))
    : draft.end && maxDate && draft.end.compare(maxDate) > 0 ? t.dateMax(shortDate(maxDate, locale))
    : draft.start && maxDate && draft.start.compare(maxDate) > 0 ? t.dateMax(shortDate(maxDate, locale))
    : draft.end && minDate && draft.end.compare(minDate) < 0 ? t.dateMin(shortDate(minDate, locale))
    : null;
  // The field's own finding (order, min, max) names the fault better than the form's "missing"
  const error = own ?? (shown(ownErr) ? ownErr : null);
  const quicks = quickRanges(quick, t, minDate, maxDate);
  const pickRange = (r: { start: CalendarDate; end: CalendarDate }) => { put({ start: r.start, end: r.end }); p.close(); };
  const described = shown(error) ? `${fid}-error` : help != null ? `${fid}-help` : undefined;
  const end = (slot: 'start' | 'end') => (
    <AriaDateField aria-labelledby={`${fid}-label ${fid}-${slot}`} aria-describedby={described} className="ds-datefield__part"
      value={draft[slot]} onChange={(d) => put({ ...draft, [slot]: d ? toCalendar(d.toString().slice(0, 10)) : null })}
      minValue={minDate ?? undefined} maxValue={maxDate ?? undefined} isDisabled={disabled}
      isInvalid={shown(error) && (own == null || reversed || out(draft[slot])) ? true : undefined} validationBehavior="aria" granularity="day" shouldForceLeadingZeros>
      <DateInput className="ds-datefield__input">{(segment) => <DateSegment segment={segment} className="ds-datefield__seg" />}</DateInput>
    </AriaDateField>
  );
  return (
    <I18nProvider locale={locale}>
      <div className={cx('ds-field ds-datefield ds-datefield--range', className)} data-keyboard-reveal="" data-invalid={shown(error) ? '' : undefined} data-disabled={disabled ? '' : undefined}
        onFocus={() => { void loadCalendar(); }}>
        <span className="ds-field__label" id={`${fid}-label`}>{label}</span>
        <span className="ds-sr" id={`${fid}-start`}>{t.rangeStart}</span>
        <span className="ds-sr" id={`${fid}-end`}>{t.rangeEnd}</span>
        <AriaGroup ref={p.group} className="ds-datefield__group" aria-labelledby={`${fid}-label`} onKeyDown={p.keys} onPointerEnter={() => { void loadCalendar(); }}>
          {end('start')}
          <span className="ds-datefield__dash" aria-hidden="true">–</span>
          {end('end')}
          <AriaButton ref={p.button} className="ds-datefield__btn" aria-label={t.calendar} aria-haspopup="dialog" aria-expanded={p.open} isDisabled={disabled}
            onPress={() => { void loadCalendar(); p.setOpen(true); }}>
            <Icon name="calendar" />
          </AriaButton>
        </AriaGroup>
        {startName && <input type="hidden" name={startName} value={value?.start ?? ''} />}
        {endName && <input type="hidden" name={endName} value={value?.end ?? ''} />}
        <FieldMessage id={fid} help={help} error={error} />
      </div>
      <CalendarLayer p={p} label={label} subtitle={t.rangeHint} t={t}>
        <CalendarPanel range value={draft.start && draft.end && !reversed ? { start: draft.start, end: draft.end } : null}
          onChange={(r) => pickRange(r as { start: CalendarDate; end: CalendarDate })} minValue={minDate} maxValue={maxDate}
          quick={quicks.map((q) => ({ label: q.label, onPick: () => pickRange(q.value) }))} quickLabel={t.quickPicks} />
      </CalendarLayer>
    </I18nProvider>
  );
}

// ---------------------------------------------------------------- ComboField

export interface ComboOption {
  value: string;
  label: string;
  /** A muted line under the label (what belongs there). */
  hint?: ReactNode;
  /** An icon chip before the label. */
  icon?: IconLike;
  color?: ChipColor;
  /** The heading the option stands under (options of one group together, in the order given). */
  group?: string;
}

function groupsOf(options: readonly ComboOption[]): { title: string | undefined; items: ComboOption[] }[] {
  const out: { title: string | undefined; items: ComboOption[] }[] = [];
  for (const o of options) {
    const last = out[out.length - 1];
    if (last && last.title === o.group) last.items.push(o);
    else out.push({ title: o.group, items: [o] });
  }
  return out;
}

function ComboItems({ options }: { options: readonly ComboOption[] }) {
  const item = (o: ComboOption) => (
    <AriaListBoxItem key={o.value} id={o.value} textValue={o.label} className="ds-combofield__option">
      {o.icon != null && <IconChip icon={o.icon} color={o.color} size="sm" />}
      <span className="ds-combofield__text">
        <span className="ds-combofield__label">{o.label}</span>
        {o.hint != null && <span className="ds-combofield__hint">{o.hint}</span>}
      </span>
      <Icon name="check" className="ds-combofield__check" />
    </AriaListBoxItem>
  );
  return groupsOf(options).map((g, i) => (g.title == null ? <Fragment key={`_${i}`}>{g.items.map(item)}</Fragment> : (
    <AriaListBoxSection key={g.title} id={`g-${g.title}`} className="ds-combofield__section">
      <AriaHeader className="ds-combofield__header">{g.title}</AriaHeader>
      {g.items.map(item)}
    </AriaListBoxSection>
  )));
}

export interface ComboFieldProps extends FieldFrame {
  /** The choices, in this order; options with the same `group` stand under one heading. */
  options: readonly ComboOption[];
  /** The chosen option's value, null while none is chosen (controlled). */
  value: string | null;
  /** Called with the picked option's value, null when the choice is cleared. */
  onChange: (value: string | null) => void;
  /** The muted text in the field while nothing is chosen. */
  placeholder?: string;
  /** The form field's name: a hidden input with the value; a Form's errors for this name show as the error. */
  name?: string;
  id?: string;
  /** Greys the field out; the list does not open. */
  disabled?: boolean;
  /** Locale of React Aria's own words (default de-CH). */
  locale?: string;
  /** Overrides of the module's words for this field (search, no match, close); the rest from FormTextProvider. */
  text?: Partial<FormText>;
}

/**
 * A searchable choice from many options (a category, an account, a merchant). Phone: a field that
 * opens the module's Sheet with a search on top and the list (tap picks and closes, every time;
 * Escape on an empty search closes). From 744: a combo box (type to filter, ↓ or the chevron opens
 * the list; Tab never opens it).
 */
export function ComboField({ locale = 'de-CH', ...props }: ComboFieldProps) {
  // React Aria's own words (spoken hints) in the module's locale, not the browser's: an app keeps
  // only the locales it ships (optimize-locales-plugin)
  return <I18nProvider locale={locale}><ComboFieldBody {...props} /></I18nProvider>;
}

function ComboFieldBody({ label, help, error: ownError, className, options, value, onChange, placeholder, name, id, disabled, text: words }: Omit<ComboFieldProps, 'locale'>) {
  const t = useFormText(words);
  const phone = usePhonePicker();
  const { contains } = useFilter({ sensitivity: 'base' });
  const auto = useId();
  const fid = id ?? auto;
  const current = options.find((o) => o.value === value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const error = useFieldError(name, ownError);
  if (phone) {
    const close = () => setOpen(false);
    return (
      <FieldShell id={fid} label={label} help={help} error={error} className={cx('ds-combofield', className)}>
        <button ref={button} id={fid} type="button" className="ds-field__select ds-combofield__trigger" aria-haspopup="dialog" disabled={disabled}
          aria-labelledby={`${fid}-label ${fid}-value`} aria-invalid={shown(error) ? true : undefined}
          aria-describedby={shown(error) ? `${fid}-error` : help != null ? `${fid}-help` : undefined}
          onClick={() => { setQuery(''); setOpen(true); }}>
          <span id={`${fid}-value`} className="ds-combofield__value" data-placeholder={current ? undefined : ''}>
            {current ? <>{current.icon != null && <IconChip icon={current.icon} color={current.color} size="sm" />}{current.label}</> : placeholder}
          </span>
          <Icon name="chevD" />
        </button>
        {name && <input type="hidden" name={name} value={value ?? ''} />}
        <Sheet open={open} onClose={close} title={label} closeLabel={t.close} tall className="ds-combosheet" returnFocus={button}>
          {/* RAC's search field clears on Escape; on an empty search Escape closes the sheet */}
          <div className="ds-combofield__body" onKeyDownCapture={(e) => { if (e.key === 'Escape' && query === '') { e.preventDefault(); e.stopPropagation(); close(); } }}>
            <AriaAutocomplete filter={contains} inputValue={query} onInputChange={setQuery}>
              <AriaSearchField className="ds-combofield__search" aria-label={t.search(typeof label === 'string' ? label : '')}>
                <Icon name="search" />
                <AriaInput placeholder={t.searchPlaceholder} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} />
                <AriaButton className="ds-combofield__clear" aria-label={t.clearSearch}><Icon name="xCircle" /></AriaButton>
              </AriaSearchField>
              {/* onSelectionChange, not onAction: a tap on an option picks it every time (with a
                  selection RAC treats a tap as selection, not as action). Tapping the chosen one
                  empties the selection: that is "keep it" and closes too. */}
              <AriaListBox className="ds-combofield__list" aria-label={typeof label === 'string' ? label : undefined} selectionMode="single" selectedKeys={value ? [value] : []}
                onSelectionChange={(keys) => {
                  const k = keys === 'all' ? null : [...keys][0];
                  if (k != null && String(k) !== value) onChange(String(k));
                  close();
                }}
                renderEmptyState={() => <p className="ds-combofield__empty">{t.noMatch(query)}</p>}>
                <ComboItems options={options} />
              </AriaListBox>
            </AriaAutocomplete>
          </div>
        </Sheet>
      </FieldShell>
    );
  }
  return (
    <AriaComboBox id={fid} data-keyboard-reveal="" className={cx('ds-field ds-combofield', className)} selectedKey={value} onSelectionChange={(k) => onChange(k == null ? null : String(k))}
      name={name} isDisabled={disabled} isInvalid={shown(error) ? true : undefined} validationBehavior="aria" menuTrigger="input" defaultFilter={contains} allowsEmptyCollection>
      <AriaLabel className="ds-field__label">{label}</AriaLabel>
      <div ref={host} className="ds-field__control ds-combofield__control">
        {current?.icon != null && <span className="ds-combofield__lead" aria-hidden="true"><IconChip icon={current.icon} color={current.color} size="sm" /></span>}
        <AriaInput className="ds-combofield__input" placeholder={placeholder} data-lead={current?.icon != null ? '' : undefined} />
        <AriaButton className="ds-combofield__chev"><Icon name="chevD" /></AriaButton>
      </div>
      {help != null && <AriaText slot="description" className="ds-field__help">{help}</AriaText>}
      <AriaFieldError className="ds-field__error"><Icon name="alert" />{error}</AriaFieldError>
      <AriaPopover className="ds-combopop" placement="bottom start" offset={popoverGap()} UNSTABLE_portalContainer={portalOf(host.current)}>
        <AriaListBox className="ds-combofield__list" renderEmptyState={() => <p className="ds-combofield__empty">{t.noMatch('')}</p>}>
          <ComboItems options={options} />
        </AriaListBox>
      </AriaPopover>
    </AriaComboBox>
  );
}
