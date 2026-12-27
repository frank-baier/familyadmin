// Building blocks of the design language (app-foundation registry module `design`). Registry-owned:
// do not edit in an application; `frontend-registry check` fails on any change. They render the
// classes of design.css and hold no look values: sizes, colours and timing are tokens. Copy is the
// app's: every visible or accessible word comes in as a prop.
import {
  Children,
  createContext,
  useSyncExternalStore,
  useContext,
  Fragment,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type CSSProperties,
  type FormEvent,
  type FormHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEventHandler,
  type Ref,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ICONS, type IconName } from './design-icons';
import {
  BREAKPOINTS,
  LONG_PRESS_MS,
  breakpointOf,
  chartPalette,
  MASKED_AMOUNT,
  SWIPE_SLOP,
  swipeArmed,
  swipeSettleMs,
  formatAmount,
  formatNumberInput,
  parseNumber,
  readAmount,
  placeAt,
  readToggle,
  resolveLength,
  sliderFraction,
  sliderKey,
  sliderTicks,
  sliderValueAt,
  snapValue,
  swipeOffset,
  swipeRelease,
  writeToggle,
  type AmountTone,
  type Breakpoint,
  type ChartPalette,
} from './design-core';
import { createPortal, flushSync } from 'react-dom';
import { useScrollEdges } from './scroll-edges';
import { useScrollMemory } from './AppShell';
import { dragVelocity } from './sheet';
import { useSheet, useSheetDrag } from './useSheet';
import { ToastRegion } from './ToastRegion';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');
type Vars = CSSProperties & Record<`--${string}`, string | number>;

// ================================================================ Icon

export interface IconProps {
  /** The icon's name: one of the built-in set, a glyph from `registerIcons`, or a key of `extra`. */
  name: IconName | (string & {});
  /** Extra classes (size and colour come from the surrounding component). */
  className?: string;
  /** Makes the icon an image with this name; without it the icon is decorative. */
  label?: string;
  /** App-owned glyphs in the same format (SVG inner markup), looked up before the set. */
  extra?: Record<string, string>;
  /** 16, 18, 22 or 28; without it the surrounding component sizes the icon. */
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const registered: Record<string, string> = {};
/** Adds app-owned glyphs (24-grid stroke SVG inner markup, from the app's code, never from data)
 *  to every Icon, so a row, tab or chip can name them like the built-in set. Call once at start. */
export function registerIcons(glyphs: Record<string, string>): void {
  Object.assign(registered, glyphs);
}

/** What an icon prop takes: a name (built-in or registered) or a ready element (an app's own SVG
 *  component); an element is rendered as it is. */
export type IconLike = IconName | (string & {}) | ReactElement;
/** Renders an icon prop: a name as <Icon>, an element unchanged. */
export function renderIcon(icon: IconLike | undefined, className?: string): ReactNode {
  if (icon == null || icon === '') return null;
  if (isValidElement(icon)) return icon;
  return <Icon name={icon as string} className={className} />;
}

/** A Lucide stroke icon (design-icons.ts) or a registered glyph. Markup is from the static set,
 *  never from data. An unknown name renders empty (and warns in development). */
export function Icon({ name, className, label, extra, size }: IconProps) {
  const inner = extra?.[name] ?? registered[name] ?? (ICONS as Record<string, string>)[name] ?? '';
  if (!inner && typeof console !== 'undefined' && (import.meta as { env?: { DEV?: boolean } }).env?.DEV) console.warn(`design: unknown icon "${name}" (registerIcons or a ReactElement)`);
  return (
    <svg
      className={cx('ds-i', size && `ds-i--${size}`, className)}
      viewBox="0 0 24 24"
      focusable="false"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
}

// ================================================================ Amount

export interface AmountProps {
  /** The amount; a negative one gets a minus (−). Not finite shows "–". */
  value: number;
  /** The unit ("CHF", "€", "pro Monat"); smaller and muted. */
  unit?: ReactNode;
  /** The unit before the number. Default: before for a three-letter currency code ("CHF 320.00"),
   *  after for a symbol or a word ("320,00 €", "12 pro Monat"). */
  unitFirst?: boolean;
  /** positive | negative | neutral | accent; "auto" makes income positive (the app decides). */
  tone?: AmountTone | 'auto';
  /** Privacy: dots instead of digits (the unit stays). */
  masked?: boolean;
  /** A second line, e.g. the foreign currency. */
  alt?: ReactNode;
  /** The large display size (34) for the page's key figure, as in a Hero. */
  hero?: boolean;
  /** Digits after the decimal mark (default 2). */
  decimals?: number;
  /** A plus before a positive amount (a minus is always shown). */
  signed?: boolean;
  /** The number format's locale (default "de-CH": 1’234.50). */
  locale?: string;
  className?: string;
  /** Render the number yourself (an app's own roles), the frame stays. */
  children?: (text: string) => ReactNode;
}

/** An amount or quantity in de-CH numbers: grouping, a real minus, fixed decimals, tabular digits
 *  and the unit beside it. `tone="auto"` makes income green, `masked` hides the figure. */
export function Amount({ value, unit, unitFirst, tone, masked = false, alt, hero = false, decimals, signed, locale, className, children }: AmountProps) {
  const first = unitFirst ?? (typeof unit === 'string' && /^[A-Z]{3}$/.test(unit));
  const text = masked ? MASKED_AMOUNT : formatAmount(value, { decimals, signed, locale });
  const resolved = tone === 'auto' ? (value > 0 ? 'positive' : undefined) : tone;
  return (
    <span className={cx('ds-amount', hero && 'ds-amount--hero', className)} data-tone={masked ? undefined : resolved} data-masked={masked ? '' : undefined}>
      {unit != null && first && <span className="ds-amount__unit ds-amount__unit--first">{unit}</span>}
      <span className="ds-amount__value">{children ? children(text) : text}</span>
      {unit != null && !first && <span className="ds-amount__unit">{unit}</span>}
      {alt != null && <span className="ds-amount__alt">{alt}</span>}
    </span>
  );
}

// ================================================================ Icon chip, initials, avatar

export type ChipColor = 'accent' | 'neutral' | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface IconChipProps {
  /** The icon: a name or an element. Without icon, text and logo the chip is an empty colour tile. */
  icon?: IconLike;
  /** Text instead of an icon (initials, a number); white on the fill. Drawn as generated content
   *  (`data-text`), like Avatar's initials: no text in the name of a link or button around it. */
  text?: string;
  /** A data slot, accent or neutral; or `fill` (a CSS colour token, e.g. `var(--area-3)`) with `on`. */
  color?: ChipColor;
  /** The fill as a CSS colour (a token, e.g. `var(--area-3)`); overrides `color`. */
  fill?: string;
  /** The icon or text colour on `fill` (a CSS colour); default: the text colour on accent. */
  on?: string;
  /** sm 22, md 40, lg 56; default 28 (40 under the "large" chip setting). */
  size?: 'sm' | 'md' | 'lg';
  /** A circle instead of the rounded square. */
  round?: boolean;
  /** The colour thin, the glyph in its dark tone: for lists where many tiles stand under each other. */
  soft?: boolean;
  /** Not yet there (planned): an outline instead of the fill. */
  outline?: boolean;
  /** A third party's logo (an <img> or <svg>) as the App Store shows app icons: the corner 22.5 %
   *  of the edge, one size in every list (F149). For a picture `LogoTile` judges the ring itself. */
  logo?: ReactNode;
  /** The logo fills the box to the edge (an app icon) instead of sitting at 64 % on white. */
  logoFill?: boolean;
  /** A visible ring (1.25 px, a cool blue-grey at 20 %): a light logo (white or near white at its rim) would
   *  melt into a white page without it. Default: on for a logo on white, off for a filling one
   *  (a dark or coloured app icon stands on its own). */
  light?: boolean;
  /** Makes the chip an image with this name; without it the chip is decorative. */
  label?: string;
  className?: string;
  /** App-owned glyphs for `icon` (Icon's `extra`). */
  extraIcons?: Record<string, string>;
}

/** The filled square in a row's lead: an icon, a letter or a logo on a colour of the kit.
 *  Decorative unless it has a `label`. */
export function IconChip({ icon, text, color, fill, on, size, round, soft, outline, logo, logoFill, light, label, className, extraIcons }: IconChipProps) {
  const style: Vars | undefined = fill ? { '--ds-ichip-bg': fill, ...(on ? { '--ds-ichip-fg': on } : {}) } : undefined;
  return (
    <span
      className={cx('ds-ichip', size && `ds-ichip--${size}`, round && 'ds-ichip--round', soft && 'ds-ichip--soft', outline && 'ds-ichip--outline', logo != null && 'ds-ichip--logo', className)}
      data-color={color != null && !fill && !logo ? String(color) : undefined}
      data-fill={logo != null && logoFill ? '' : undefined}
      data-light={logo != null && (light ?? !logoFill) ? '' : undefined}
      data-text={logo == null && !icon && text ? text : undefined}
      style={style}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {/* A text is drawn from data-text (generated content, F179), never as a text node */}
      {logo ?? (icon ? (isValidElement(icon) ? icon : <Icon name={icon as string} extra={extraIcons} />) : null)}
    </span>
  );
}

/** A picture reads light when most of its rim is near white (or clear): it needs the ring. A
 *  picture the canvas may not read (another origin without CORS) counts as light. */
export function lightRim(img: HTMLImageElement): boolean {
  // A picture without its own size (an SVG with only a viewBox) cannot be drawn reliably
  if (!img.naturalWidth || !img.naturalHeight) return true;
  try {
    const n = 12;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return true;
    x.drawImage(img, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data;
    let light = 0;
    let all = 0;
    for (let i = 0; i < n; i++) {
      for (const [px, py] of [[i, 0], [i, n - 1], [0, i], [n - 1, i]] as const) {
        const k = (py * n + px) * 4;
        all++;
        if ((d[k + 3] ?? 0) < 20 || Math.min(d[k] ?? 0, d[k + 1] ?? 0, d[k + 2] ?? 0) >= 225) light++;
      }
    }
    return light / all >= 0.6;
  } catch {
    return true;
  }
}

export interface LogoTileProps {
  /** The picture's URL; empty counts as missing (shows `fallback`). */
  src: string;
  /** The picture fills the tile to the edge (an app icon) instead of sitting at 64 % on white. */
  fill?: boolean;
  /** The tile size as IconChip's: sm 22, md 40, lg 56; default 28. */
  size?: IconChipProps['size'];
  /** Makes the tile an image with this name; without it the tile is decorative. */
  label?: string;
  /** Forces the ring on or off; default: always on white, judged from the picture's rim with `fill`. */
  light?: boolean;
  className?: string;
  /** Called once when the picture fails to load. */
  onError?: () => void;
  /** The chip shown instead when the picture fails or `src` is empty (an app's glyph, initials). */
  fallback?: Pick<IconChipProps, 'icon' | 'text' | 'color' | 'fill' | 'on' | 'extraIcons'>;
}

/** A third party's logo picture as a tile like the App Store's (F149): `fill` (an app icon, an
 *  apple-touch-icon) fills the tile to the edge, else it sits on white; every tile has one size and
 *  corner (22.5 %), and only a light picture gets the ring (judged from the rim once loaded).
 *  Loading, the tile stands in its final size in the skeleton tone (no shift when the picture
 *  comes); with `fallback` (F165: an app list's own glyph, initials) a picture that fails or is
 *  missing (`src` empty, a 204 or 404 from the icon route) shows that chip in the same size instead. */
export function LogoTile({ src, fill, size, label, light, className, onError, fallback }: LogoTileProps) {
  const [rim, setRim] = useState<boolean | null>(null);
  // The state belongs to one picture: a new src starts over
  const [state, setState] = useState<{ src: string; is: 'loading' | 'shown' | 'failed' }>({ src, is: src ? 'loading' : 'failed' });
  const is = state.src === src ? state.is : src ? 'loading' : 'failed';
  const img = useRef<HTMLImageElement>(null);
  // A picture from the cache can be complete before React listens
  useLayoutEffect(() => {
    const el = img.current;
    if (el?.complete) setState({ src, is: el.naturalWidth > 0 ? 'shown' : 'failed' });
  }, [src]);
  if (is === 'failed' && fallback) return <IconChip {...fallback} size={size} label={label} className={className} />;
  return (
    <IconChip size={size} label={label} logoFill={fill} light={light ?? (fill ? rim === true : true)} className={cx(is === 'loading' && 'ds-ichip--loading', className)}
      logo={<img ref={img} src={src || undefined} alt="" loading="lazy" decoding="async" draggable={false}
        onError={() => { setState({ src, is: 'failed' }); onError?.(); }}
        onLoad={(e) => { setState({ src, is: 'shown' }); if (fill && light == null) setRim(lightRim(e.currentTarget)); }} />} />
  );
}

export interface LookSwatchProps {
  /** The corner step to show (a value of the shape setting); default: the page's own. */
  shape?: string;
  /** The shadow step to show (a value of the elevation setting); default: the page's own. */
  elevation?: string;
  className?: string;
}

/** A look step as a small picture (F164): a real box at 60 % on the page tone, with the step's
 *  corner (`shape`) or shadow (`elevation`); what is not given comes from the page as it is. */
export function LookSwatch({ shape, elevation, className }: LookSwatchProps) {
  return (
    <span className={cx('ds-lookswatch', className)} data-shape={shape} data-elevation={elevation} aria-hidden="true">
      <span className="ds-lookswatch__box"><span className="ds-lookswatch__line" /><span className="ds-lookswatch__line ds-lookswatch__line--short" /></span>
    </span>
  );
}

export interface LookPickerProps<T extends string> {
  /** The setting's name (Rundung, Schatten): the head of the entry and the radio group's name. */
  label: string;
  /** Which look the steps show: their corner or their shadow. */
  kind: 'shape' | 'elevation';
  /** The steps in order: each a value (the step's name) and its word under the picture. */
  options: Array<{ value: T; label: string }>;
  /** The chosen step. */
  value: T;
  /** Called with the step chosen by tap or arrow key. */
  onChange: (value: T) => void;
  /** At the end of the head: a text action (back to the app's own step). */
  action?: ReactNode;
}

/** A setting with a few look steps side by side, each a picture with its word (F164; the profile
 *  module's "Darstellung"): an entry of a SettingsGroup (a list item), a radio group with arrow keys.
 *  The words wrap (at syllables), the pictures keep their size: a choice moves nothing. */
export function LookPicker<T extends string>({ label, kind, options, value, onChange, action }: LookPickerProps<T>) {
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  const style: Vars = { '--ds-lookpick-n': options.length };
  return (
    <li className="ds-lookpick">
      <div className="ds-lookpick__head"><span className="ds-lookpick__title" id={id}>{label}</span>{action}</div>
      <div className="ds-lookpick__opts" role="radiogroup" aria-labelledby={id} style={style}>
        {options.map((o, i) => (
          <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" className="ds-lookpick__opt" aria-checked={o.value === value} tabIndex={i === at ? 0 : -1} data-value={o.value}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const next = (i + step + options.length) % options.length;
              const option = options[next];
              if (!option) return;
              onChange(option.value);
              refs.current[next]?.focus();
            }}>
            <LookSwatch {...(kind === 'shape' ? { shape: o.value } : { elevation: o.value })} />
            <span className="ds-lookpick__label">{o.label}</span>
          </button>
        ))}
      </div>
    </li>
  );
}

/** First letters of the first and last word ("Anna Muster" → "AM"). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = [...(words[0] ?? '')][0] ?? '';
  const last = words.length > 1 ? [...(words[words.length - 1] ?? '')][0] ?? '' : '';
  return (first + last).toUpperCase();
}

export interface InitialsProps {
  /** The person's name; the first letters of its first and last word are shown. */
  name: string;
  /** A soft colour; `nameColor(name)` gives a person the same one in every list. Default neutral. */
  color?: ChipColor;
  /** The fill as a CSS colour token instead of `color`; drawn a shade darker so the letters keep AA. */
  fill?: string;
  /** The letter colour on `fill` (a CSS colour). */
  on?: string;
  className?: string;
}

/** One of the first seven data colours for a name, always the same one (the eighth is grey). */
export function nameColor(name: string): ChipColor {
  let h = 0;
  for (const c of name.trim().toLowerCase()) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return ((h % 7) + 1) as ChipColor;
}

/** A person or an account in a list: round, 40, neutral or in a soft `color`. */
export function Initials({ name, color, fill, on, className }: InitialsProps) {
  const style: Vars | undefined = fill ? { '--ds-initials-bg': fill, ...(on ? { '--ds-initials-fg': on } : {}) } : undefined;
  return <span className={cx('ds-initials', fill && 'ds-initials--filled', className)} data-color={fill ? undefined : color == null ? undefined : String(color)} style={style} aria-hidden="true">{initialsOf(name)}</span>;
}

export interface AvatarProps {
  /** The person's name: its initials stand in while there is no photo or it fails to load. */
  name: string;
  /** The photo's URL. */
  photo?: string;
  /** 72 instead of 36 (a profile page's head). */
  large?: boolean;
  className?: string;
}

/** The signed-in person in the header: photo or initials in the container tone. */
export function Avatar({ name, photo, large = false, className }: AvatarProps) {
  // The failure belongs to the address: a new photo gets its own try
  const [broken, setBroken] = useState<string | null>(null);
  const show = photo != null && photo !== '' && broken !== photo;
  return (
    // Initials as generated content: the header button's name ("Profile") is not contradicted by
    // visible text (axe label-content-name-mismatch).
    <span className={cx('ds-avatar', large && 'ds-avatar--lg', className)} aria-hidden="true" data-initials={show ? undefined : initialsOf(name)}>
      {show && <img src={photo} alt="" onError={() => setBroken(photo)} />}
    </span>
  );
}

// ================================================================ Groups and rows

export interface GroupProps {
  /** The rows (`Row`), and nothing else: a block of other content is a box of its own. */
  children: ReactNode;
  /** Separators from the row edge (rows without a lead). */
  flush?: boolean;
  /** No longer changes anything: every lead sits in the one 44 column (kept for old call sites). */
  lead40?: boolean;
  /** Rows at least 60 high. */
  tall?: boolean;
  /** The block's actions in a foot under the rows (from the text edge), for an action that does
   *  not fit into the section head: e.g. a primary and a quiet button. */
  foot?: ReactNode;
  /** Hundreds of rows: from the 25th row on a row off screen is skipped until it comes near
   *  (content-visibility), its height taken from --ds-row-estimate ('media':
   *  --ds-row-estimate-media) until it was drawn. Only for long lists (50 rows and more); a short
   *  list gains nothing. */
  long?: boolean | 'media';
  /** The list's name for screen readers when no section head names it. */
  label?: string;
  /** The rows are a single choice (a radio group): each `Row option` is a radio with a check at
   *  its end; arrow keys move and choose, as in a native radio group. `label` names the group. */
  choice?: { value: string | null; onChange: (value: string) => void; label: string };
  className?: string;
}

const GroupChoice = createContext<GroupProps['choice'] | null>(null);

/** A calm surface of rows (a <ul>; Row renders the <li>). Nothing in a group is a card again. */
export function Group({ children, flush, lead40, tall, foot, long, label, choice, className }: GroupProps) {
  const onKeyDown = choice ? (e: ReactKeyboardEvent<HTMLUListElement>) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])')];
    const at = radios.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    const next = radios[(at + step + radios.length) % radios.length];
    next?.focus();
    const value = next?.dataset.value;
    if (value != null) choice.onChange(value);
  } : undefined;
  // One radio is always in the Tab order: the chosen one, else the first that can be chosen (a value
  // whose option is gone, or an option disabled later, left the group without a stop)
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (!choice || !list.current) return;
    const radios = [...list.current.querySelectorAll<HTMLElement>('[role="radio"]')];
    const enabled = radios.filter((el) => el.getAttribute('aria-disabled') !== 'true');
    const stop = enabled.find((el) => el.getAttribute('aria-checked') === 'true') ?? enabled[0];
    for (const el of radios) el.tabIndex = el === stop ? 0 : -1;
  });
  return (
    <ul ref={list} className={cx('ds-group', flush && 'ds-group--flush', tall && 'ds-group--60', long && 'ds-group--long', className)} aria-label={choice?.label ?? label} role={choice ? 'radiogroup' : undefined} onKeyDown={onKeyDown} data-lead40={lead40 ? '' : undefined} data-media={long === 'media' ? '' : undefined}>
      <GroupChoice.Provider value={choice ?? null}>{children}</GroupChoice.Provider>
      {foot != null && <li className="ds-group__foot" role={choice ? 'none' : undefined}>{foot}</li>}
    </ul>
  );
}

export interface DisclosureProps {
  /** The head's text; a heading at `level`. */
  title: ReactNode;
  /** A line under the title that says what is inside while closed (muted). */
  summary?: ReactNode;
  /** An icon in the chip style of the row leads (an icon name or an IconChip). */
  icon?: IconLike;
  /** Controlled: open or not; with onToggle. Without it the disclosure keeps its own state. */
  open?: boolean;
  /** Uncontrolled: open on first render. */
  defaultOpen?: boolean;
  /** Called with the new state when the head is pressed. */
  onToggle?: (open: boolean) => void;
  /** The heading level of its head (default 3). */
  level?: 2 | 3 | 4;
  children: ReactNode;
  className?: string;
  id?: string;
}

/**
 * A box that opens in place: a head (icon chip, title, summary, a chevron that turns) and the
 * content under a separator. Alone it is its own box; several in a DisclosureGroup share one box
 * with separators. The head's hover surface keeps the box's air and radius rule (6 inside, the
 * radius concentric); a closed box alone takes the hover tone as a whole.
 */
export function Disclosure({ title, summary, icon, open, defaultOpen, onToggle, level = 3, children, className, id }: DisclosureProps) {
  const auto = useId();
  const did = id ?? auto;
  const [own, setOwn] = useState(Boolean(defaultOpen));
  const isOpen = open ?? own;
  const H = `h${level}` as 'h3';
  // An IconChip passed as the icon is the lead itself (never a chip inside a chip)
  const lead = icon == null ? null : isValidElement(icon) && (icon.type === IconChip || (icon.props as { className?: string }).className?.includes('ds-ichip')) ? icon : <IconChip icon={icon} />;
  return (
    <section className={cx('ds-disclosure', className)} data-open={isOpen ? '' : undefined}>
      <H className="ds-disclosure__h">
        <button
          type="button"
          className="ds-disclosure__head"
          id={`${did}-head`}
          aria-expanded={isOpen}
          aria-controls={`${did}-panel`}
          onClick={() => {
            if (open == null) setOwn(!isOpen);
            onToggle?.(!isOpen);
          }}
        >
          {lead && <span className="ds-disclosure__lead">{lead}</span>}
          <span className="ds-disclosure__text">
            <span className="ds-disclosure__title">{title}</span>
            {summary != null && <span className="ds-disclosure__summary">{summary}</span>}
          </span>
          <Icon name="chevD" className="ds-disclosure__chev" />
        </button>
      </H>
      <div className="ds-disclosure__panel" id={`${did}-panel`} role="region" aria-labelledby={`${did}-head`} inert={!isOpen || undefined}>
        <div className="ds-disclosure__clip">
          <div className="ds-disclosure__body">{children}</div>
        </div>
      </div>
    </section>
  );
}

export interface DisclosureGroupProps {
  /** The disclosures. */
  children: ReactNode;
  /** Names the box as a group for screen readers. */
  label?: string;
  className?: string;
}

/** Several disclosures in one box, separated by lines. */
export function DisclosureGroup({ children, label, className }: DisclosureGroupProps) {
  return <div className={cx('ds-disclosures', className)} role={label ? 'group' : undefined} aria-label={label}>{children}</div>;
}

export interface SwipeAction {
  label: string;
  icon?: IconLike;
  tone?: 'negative' | 'positive' | 'accent' | 'warning' | 'neutral';
  onAction: () => void;
}

export type Tone = 'positive' | 'negative' | 'warning' | 'neutral';

/** What `Row link` hands to the app's link component. */
export interface RowLinkProps { href: string; className: string; children: ReactNode; id?: string; onClick?: () => void; 'aria-current'?: 'page'; target?: string; rel?: string }

export interface RowProps {
  /** The row's name, one line (it shortens with an ellipsis; `wrap` lets it wrap). */
  title: ReactNode;
  /** One line under the title; an array joins with " · " and only the last part shortens. */
  subtitle?: ReactNode | ReactNode[];
  /** The subtitle wraps instead of shortening (a sentence, a reason, a rule): up to
   *  `--ds-row-subtitle-lines` lines (3), the parts flow inline with " · ". */
  subtitleWrap?: boolean;
  /** The mark in the lead column: IconChip, Initials, Avatar, LogoLead, CalendarLead, PageLead. */
  lead?: ReactNode;
  /** 'start': the lead stands at the top of a tall row with the row's air (as the module's own
   *  large leads do), for an app's own lead (a medal, a thumbnail, a pair of avatars). */
  leadAlign?: 'start';
  /** The figure at the end (an `Amount`, a count, a state). */
  value?: ReactNode;
  /** The value's tone (positive, negative, warning, muted …); colour never says it alone. */
  valueTone?: Tone;
  /** A second, smaller line at the end under the value (a time, a date). */
  meta?: ReactNode;
  /** The meta line's tone. */
  metaTone?: Tone;
  /** Anything at the end instead of value/meta (a switch, a button, a stamp). */
  end?: ReactNode;
  /** The row is a link to this address (the whole row is the target). */
  href?: string;
  /** With `href`: opens in a new tab (target=_blank, rel=noopener noreferrer), an arrow at the end
   *  instead of a chevron. */
  external?: boolean;
  /** The row is a button (opens a sheet, a detail); prefer `href` for a page. */
  onClick?: () => void;
  /** A chevron at the end: only where it says "more of this" (the show-all row, a row that opens a
   *  list); off by default, on for `more`. */
  chevron?: boolean;
  /** One button at the row's end (a sibling of the row, never nested; same look in every group):
   *  a Button with size="small", variant secondary. The entry's hover covers it. */
  endAction?: ReactNode;
  /** A check row (a task): the row is a checkbox with the check in the lead column; a checked
   *  title is struck through (done). For an option that is on or off use `toggle`. */
  check?: { checked: boolean; onChange: (checked: boolean) => void };
  /** A switch row: the row is a switch with the switch at the end. */
  toggle?: { checked: boolean; onChange: (checked: boolean) => void };
  /** In a `Group choice`: this row's value; the row is a radio with a check at its end. */
  option?: string;
  /** An option that cannot be chosen now (`option`; dimmed, aria-disabled, arrow keys skip it).
   *  Say why in its subtitle. */
  disabled?: boolean;
  /** A row of a multiple choice: a checkbox with the check at its end; the lead stays and a chosen
   *  title is not struck through (a pick, not a task done). */
  select?: { selected: boolean; onChange: (selected: boolean) => void; disabled?: boolean };
  /** Its own round check button in the lead column (a task you tick off) while the row itself
   *  still opens (href, onClick): two targets, the check 44 wide. `ring`: a coloured ring
   *  (priority) around the open check. `color`: the ring and the done fill in a colour of the
   *  data (a person's colour, a token: `var(--ds-color-data-3)`). `paused`: a dashed ring with a pause
   *  mark and no button (it cannot be ticked off now). Without `onToggle` the check is a mark,
   *  not a button (a done entry that cannot be taken back); with it a done check takes it back
   *  (a history row). */
  checkButton?: { done: boolean; onToggle?: (done: boolean) => void; label: string; ring?: 'accent' | Tone; color?: string; paused?: boolean };
  /** Small pills in the text column under the subtitle (labels, tags). */
  tags?: ReactNode;
  /** A middle column from 744 on (a date, a person, a booking's purpose between the title and the
   *  value; up to two lines); hidden on a phone, where the subtitle carries it. With `metaLine`
   *  the middle and the end stand centred beside title and meta line. */
  middle?: ReactNode;
  /** `actions` under `after` instead of above it (a text first, then what to do with it). */
  actionsLast?: boolean;
  /** Bold title and a dot before it. */
  unread?: boolean;
  /** Finished without a check of its own (a read article, a past trip): the title steps back;
   *  'strike' also strikes it through. With a check use `check` or `checkButton`. */
  done?: boolean | 'strike';
  /** The entry shown beside the list (SplitView): a ring on the entry, aria-current. */
  selected?: boolean;
  /** Title over up to three lines. */
  wrap?: boolean;
  /** `double`: two lines of text; `media`: a picture lead; `tall`: at least 72 high (`--ds-row-height-tall`). */
  size?: 'double' | 'media' | 'tall';
  /** Two-line grid: value top right, the subtitle and then `metaLine` under title and value to the
   *  end (on a phone the title gets the width the value leaves, the second line the whole row).
   *  `metaLine={true}`: only the subtitle, in that place (a booking: merchant and amount, the
   *  category under both). */
  metaLine?: ReactNode;
  /** The row opens something in place (aria-expanded). */
  expanded?: boolean;
  /** Text actions on a line under the row. */
  actions?: ReactNode;
  /** A slot under the row (a suggestion). */
  after?: ReactNode;
  /** Actions behind the row: `end` shows on a swipe to the left, `start` on a swipe to the right.
   *  A full swipe runs the first action of that side. */
  swipe?: { start?: SwipeAction[]; end?: SwipeAction[] };
  /** Separator from the row edge for this row. */
  flush?: boolean;
  /** The "show all" row at the end of a shortened list: title in the link colour. */
  more?: boolean;
  /** A link component of the app's router. Spread everything it gets onto the link: besides href,
   *  className and children also id, onClick, aria-current (`selected`) and target/rel (`external`). */
  link?: (props: RowLinkProps) => ReactNode;
  className?: string;
  id?: string;
  /** Attributes of the row's own `<li>` (F159): a class and `data-*` (an entry's id), so keyboard
   *  navigation, a focus return or an animation finds the entry without `closest('li')`. The module's
   *  own classes stay; `ref`, `role` and children are the row's. */
  liProps?: RowLiProps;
}

/** What `Row liProps` takes: a class, a style and `data-*` attributes of the entry's `<li>`. */
export type RowLiProps = Pick<HTMLAttributes<HTMLLIElement>, 'className' | 'style' | 'title'> & { [data: `data-${string}`]: string | number | boolean | undefined };

/** The round check of `Row checkButton`: a checkbox, or a mark when it cannot be pressed (paused,
 *  no onToggle). */
function CheckButton({ done, onToggle, label, ring, color, paused }: NonNullable<RowProps['checkButton']>) {
  const style: Vars | undefined = color ? { '--ds-check-color': color } : undefined;
  const mark = <span className="ds-check" aria-hidden="true"><Icon name={paused ? 'pause' : 'check'} /></span>;
  if (paused || !onToggle) {
    return <span className="ds-checkbtn ds-checkbtn--mark" role="img" aria-label={label} style={style} data-color={color ? '' : undefined} data-ring={paused ? undefined : ring} data-done={done && !paused ? '' : undefined} data-paused={paused ? '' : undefined}>{mark}</span>;
  }
  return (
    <button type="button" className="ds-checkbtn" role="checkbox" aria-checked={done} aria-label={label} style={style} data-color={color ? '' : undefined} data-ring={ring} onClick={() => onToggle(!done)}>
      {mark}
    </button>
  );
}

/** A row value of words ("Heute", "verbunden") rather than a figure: it takes the text face, not
 *  the brand's numeric one (a figure, an Amount or an element keeps the numeric face). */
function isWords(v: ReactNode): boolean {
  return typeof v === 'string' && /\p{L}{3}/u.test(v) && !/\d/.test(v);
}

/** One entry of a `Group`: lead, title, subtitle and a value or control at the end. The whole row
 *  opens (`href`, `onClick`), checks, toggles or chooses; `swipe` adds actions that also need a
 *  visible way. */
export function Row(props: RowProps) {
  const { title, subtitle, subtitleWrap, external, value, valueTone, meta, metaTone, href, unread, wrap, size, metaLine, expanded, actions, after, swipe, flush, more, link, className, id, endAction, check, toggle, selected, leadAlign, option, disabled, select, checkButton, tags, middle, actionsLast, liProps, done } = props;
  const choice = useContext(GroupChoice);
  const grid = metaLine != null && metaLine !== false;
  const radio = choice != null && option != null;
  const chosen = radio && choice.value === option;
  const lead = check ? <span className="ds-check" aria-hidden="true"><Icon name="check" /></span> : checkButton ? <span className="ds-checkbtn__room" aria-hidden="true" /> : props.lead;
  const end = toggle ? <span className="ds-switch" aria-hidden="true"><span /></span>
    : radio || select ? <span className="ds-row__pick" aria-hidden="true"><Icon name="check" /></span> : props.end;
  const onClick = check ? () => check.onChange(!check.checked) : toggle ? () => toggle.onChange(!toggle.checked)
    : radio ? () => choice.onChange(option) : select ? () => select.onChange(!select.selected) : props.onClick;
  const chevron = !(external && href != null) && (props.chevron ?? more === true);
  const subtitleParts = Array.isArray(subtitle) ? subtitle.filter((p) => p != null && p !== '') : subtitle != null ? [subtitle] : [];
  const rowClass = cx('ds-row', lead == null && 'ds-row--nolead', size && `ds-row--${size}`, grid && 'ds-row--grid', unread && 'ds-row--unread', done && 'ds-row--done', done === 'strike' && 'ds-row--strike', more && 'ds-row--more', leadAlign === 'start' && 'ds-row--lead-start', (radio || select) && 'ds-row--pick', value != null && end == null && !grid && subtitleParts.length > 0 && 'ds-row--figure', middle != null && 'ds-row--middle', className);
  const content = (
    <>
      {lead != null && <span className="ds-row__lead">{lead}</span>}
      <span className="ds-row__body">
        <span className={cx('ds-row__title', wrap && 'ds-row__title--wrap')}>
          {unread && <span className="ds-dot" aria-hidden="true" />}
          <span>{title}</span>
        </span>
        {subtitleParts.length > 0 && !grid && (
          <span className={cx('ds-row__subtitle', subtitleWrap && 'ds-row__subtitle--wrap')}>{subtitleParts.map((p, i) => <span key={i}>{p}</span>)}</span>
        )}
        {tags != null && <span className="ds-row__tags">{tags}</span>}
      </span>
      {middle != null && <span className="ds-row__middle">{middle}</span>}
      {end != null ? (
        <span className="ds-row__end">{end}</span>
      ) : value != null || meta != null ? (
        <span className="ds-row__end">
          {value != null && <span className="ds-row__value" data-tone={valueTone} data-words={isWords(value) ? '' : undefined}>{value}</span>}
          {meta != null && !grid && <span className="ds-row__meta" data-tone={metaTone}>{meta}</span>}
        </span>
      ) : null}
      {chevron && <Icon name="chevR" className="ds-row__chev" />}
      {external && href != null && <Icon name="arrowUpRight" className="ds-row__chev" />}
      {grid && <span className="ds-row__meta-line">{subtitleParts.map((p, i) => <span key={i}>{p}</span>)}{metaLine === true ? null : metaLine}</span>}
    </>
  );
  let row: ReactNode;
  if (href != null && link) row = link({ href, className: rowClass, children: content, id, onClick, 'aria-current': selected ? 'page' : undefined, target: external ? '_blank' : undefined, rel: external ? 'noopener noreferrer' : undefined });
  else if (href != null) row = <a href={href} className={rowClass} id={id} onClick={onClick} aria-current={selected ? 'true' : undefined} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}>{content}</a>;
  else if (check || toggle) row = <button type="button" className={rowClass} id={id} role={check ? 'checkbox' : 'switch'} aria-checked={(check ?? toggle)!.checked} onClick={onClick}>{content}</button>;
  else if (radio) row = <button type="button" className={rowClass} id={id} role="radio" aria-checked={chosen} aria-disabled={disabled || undefined} tabIndex={chosen || (choice.value == null && !disabled) ? 0 : -1} data-value={option} onClick={disabled ? undefined : onClick}>{content}</button>;
  else if (select) row = <button type="button" className={rowClass} id={id} role="checkbox" aria-checked={select.selected} aria-disabled={select.disabled || undefined} onClick={select.disabled ? undefined : onClick}>{content}</button>;
  else if (onClick != null) row = <button type="button" className={rowClass} id={id} onClick={onClick} aria-expanded={expanded} aria-current={selected ? 'true' : undefined}>{content}</button>;
  else row = <div className={rowClass} id={id}>{content}</div>;

  const swipeRef = useRef<HTMLLIElement>(null);
  const settling = useSwipe(swipeRef, swipe);
  // While the row springs back after an action it keeps the actions it showed (F167: the app may
  // already swap read for unread)
  const shownSwipe = useRef(swipe);
  if (!settling) shownSwipe.current = swipe;
  const acts = settling ? shownSwipe.current : swipe;
  return (
    <li {...liProps} ref={swipeRef} className={cx(flush && 'ds-li--flush', swipe && 'ds-li--swipe', endAction != null && 'ds-li--action', checkButton && 'ds-li--checkbtn', liProps?.className)} role={choice ? 'none' : undefined}>
      {acts?.start && acts.start.length > 0 && <SwipeActs side="start" actions={acts.start} />}
      {acts?.end && acts.end.length > 0 && <SwipeActs side="end" actions={acts.end} />}
      {row}
      {checkButton && <CheckButton {...checkButton} />}
      {endAction != null && <div className="ds-row__action">{endAction}</div>}
      {(actions != null || after != null) && (
        <div className="ds-row-after">
          {actions != null && !actionsLast && <div className="ds-row-actions">{actions}</div>}
          {after}
          {actions != null && actionsLast && <div className="ds-row-actions">{actions}</div>}
        </div>
      )}
    </li>
  );
}

function SwipeActs({ side, actions }: { side: 'start' | 'end'; actions: SwipeAction[] }) {
  return (
    <div className={cx('ds-swipe__acts', side === 'start' && 'ds-swipe__acts--start')} data-side={side}>
      {actions.map((a) => (
        <button key={a.label} type="button" className="ds-swipe__btn" data-tone={a.tone} tabIndex={-1} onClick={a.onAction}>
          {renderIcon(a.icon)}
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Swipe on a row's <li>, as in Mail (F167): horizontal drags move the row (--ds-swipe-x), vertical
 * ones scroll. A finger, a pen and the mouse (the main button: a drag on a desktop, F159) swipe; a
 * click that ends a mouse swipe does not open the row. The actions behind the row widen with it;
 * past the commit line the first one takes the whole width (`data-armed`) and runs on release. A
 * tap on an action runs it and closes the row; closing springs back with the finger's speed
 * (`--ds-swipe-ms`) and the row shows the actions it had until it is closed (`true` is returned
 * while it settles: an app that swaps an action, read to unread, swaps it after). The widths are
 * read once, when the drag is decided, never per move (a forced layout per move). Keyboard and
 * screen reader users reach the same actions through the row's own menu, its check button or its
 * detail page (the swipe is a shortcut, never the only way).
 */
export function useSwipe(ref: RefObject<HTMLLIElement | null>, swipe: RowProps['swipe']): boolean {
  const actions = useRef(swipe);
  actions.current = swipe;
  const enabled = !!(swipe?.start?.length || swipe?.end?.length);
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    const li = ref.current;
    if (!li || !enabled) return;
    let start: { x: number; y: number; t: number; id: number; base: number } | null = null;
    let decided: 'x' | 'y' | null = null;
    let offset = 0;
    let raw = 0;
    // Places over time, for the speed at the end (dragVelocity: the last 100 ms, letting go included)
    let samples: Array<{ t: number; y: number }> = [];
    let size = { startWidth: 0, endWidth: 0, rowWidth: 0 };
    // A mouse swipe ends in a click on the li (pointer capture): swallowed, the row does not open
    let swallowClick = false;
    let settleTimer = 0;
    let settleEnd: (() => void) | null = null;
    const measure = () => {
      const s = li.querySelector<HTMLElement>('[data-side="start"]');
      const e = li.querySelector<HTMLElement>('[data-side="end"]');
      size = { startWidth: s?.offsetWidth ?? 0, endWidth: e?.offsetWidth ?? 0, rowWidth: li.offsetWidth };
    };
    const flag = (name: string, on: boolean) => { if (on !== li.hasAttribute(name)) li.toggleAttribute(name, on); };
    // Only style writes here: no layout read while the finger moves
    const draw = (x: number) => {
      offset = x;
      li.style.setProperty('--ds-swipe-x', `${x}px`);
      li.style.setProperty('--ds-swipe-w', `${Math.abs(x)}px`);
      flag('data-open', x !== 0);
    };
    const settled = () => {
      window.clearTimeout(settleTimer);
      const end = settleEnd;
      settleEnd = null;
      end?.();
    };
    // To a place: open at the actions' width, or closed (the actions stay as they were until the
    // row is back: their width, the armed look and, through `settling`, the rendered actions)
    const settle = (x: number, velocity = 0) => {
      settled();
      const ms = swipeSettleMs(Math.abs(x - offset), velocity);
      li.style.setProperty('--ds-swipe-ms', `${ms}`);
      offset = x;
      li.style.setProperty('--ds-swipe-x', `${x}px`);
      if (x !== 0) {
        li.style.setProperty('--ds-swipe-w', `${Math.abs(x)}px`);
        flag('data-armed', false);
        flag('data-open', true);
        return;
      }
      flag('data-open', false);
      flag('data-settling', true);
      setSettling(true);
      const row = li.querySelector(':scope > .ds-row');
      const done = (e: TransitionEvent) => { if (e.target === row && e.propertyName === 'transform') settled(); };
      li.addEventListener('transitionend', done);
      settleEnd = () => {
        li.removeEventListener('transitionend', done);
        if (offset !== 0) return;
        flag('data-settling', false);
        flag('data-armed', false);
        li.style.removeProperty('--ds-swipe-w');
        setSettling(false);
      };
      // Reduced motion (no transition) or a row that left: the timer ends it
      settleTimer = window.setTimeout(settled, ms + 80);
    };
    const down = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as Element).closest('.ds-swipe__acts')) return;
      swallowClick = false;
      start = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, base: offset };
      samples = [{ t: e.timeStamp, y: e.clientX }];
      decided = null;
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!decided) {
        if (Math.abs(dx) < SWIPE_SLOP && Math.abs(dy) < SWIPE_SLOP) return;
        decided = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (decided === 'x') {
          // A row still springing back is taken up where it is
          settled();
          measure();
          li.setAttribute('data-swiping', '');
          // A synthetic or ended pointer cannot be captured (the drag goes on without)
          try { li.setPointerCapture(e.pointerId); } catch { /* not an active pointer */ }
          // The mouse: no text selection that follows the drag, no click at its end
          if (e.pointerType === 'mouse') { swallowClick = true; getSelection()?.removeAllRanges(); }
        }
      }
      if (decided !== 'x') return;
      raw = start.base + dx;
      draw(swipeOffset(raw, size));
      flag('data-armed', swipeArmed(raw, size));
      samples.push({ t: e.timeStamp, y: e.clientX });
      if (samples.length > 20) samples.shift();
    };
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const wasX = decided === 'x';
      const velocity = dragVelocity([...samples, { t: e.timeStamp, y: e.clientX }]);
      start = null;
      li.removeAttribute('data-swiping');
      if (!wasX) return;
      // The release decides on the finger's real path (a long pull commits)
      const result = swipeRelease(raw, velocity, size);
      if (result.commit) {
        const list = result.commit === 'end' ? actions.current?.end : actions.current?.start;
        settle(0, velocity);
        list?.[0]?.onAction();
        return;
      }
      settle(result.open === 'end' ? -size.endWidth : result.open === 'start' ? size.startWidth : 0, velocity);
    };
    // The system took the finger (notification centre, a call): back to where the row was, nothing runs
    const cancel = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const { base } = start;
      start = null;
      li.removeAttribute('data-swiping');
      if (decided === 'x') settle(base);
    };
    const clickCapture = (e: MouseEvent) => {
      if (swallowClick) {
        swallowClick = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // A tap on an action runs it (its own handler, after this) and closes the row
      if ((e.target as Element).closest('.ds-swipe__acts')) {
        if (offset !== 0) settle(0);
        return;
      }
      // A tap on the open row closes it instead of following the row's link.
      if (offset !== 0) {
        e.preventDefault();
        e.stopPropagation();
        settle(0);
      }
    };
    // An open row closes when the page scrolls or a finger goes down anywhere else
    const elsewhere = (e: Event) => {
      if (offset !== 0 && !(e.target instanceof Node && li.contains(e.target))) settle(0);
    };
    const scrolled = () => { if (offset !== 0 && !start) settle(0); };
    // A link dragged by the mouse would leave with the swipe
    const noDrag = (e: DragEvent) => { if (start) e.preventDefault(); };
    document.addEventListener('pointerdown', elsewhere, true);
    document.addEventListener('scroll', scrolled, true);
    li.addEventListener('pointerdown', down);
    li.addEventListener('pointermove', move);
    li.addEventListener('pointerup', up);
    li.addEventListener('pointercancel', cancel);
    li.addEventListener('click', clickCapture, true);
    li.addEventListener('dragstart', noDrag);
    return () => {
      window.clearTimeout(settleTimer);
      li.removeEventListener('dragstart', noDrag);
      li.removeEventListener('pointerdown', down);
      li.removeEventListener('pointermove', move);
      li.removeEventListener('pointerup', up);
      li.removeEventListener('pointercancel', cancel);
      li.removeEventListener('click', clickCapture, true);
      document.removeEventListener('pointerdown', elsewhere, true);
      document.removeEventListener('scroll', scrolled, true);
    };
  }, [ref, enabled]);
  return settling;
}

// ================================================================ Section, month and day heads

/** A remembered open/closed state for a folding head (localStorage under `key`). */
export function useStoredToggle(key: string, initial = true): [boolean, () => void] {
  const [open, setOpen] = useState(() => readToggle(key, initial));
  const toggle = useCallback(() => setOpen((o) => { writeToggle(key, !o); return !o; }), [key]);
  return [open, toggle];
}

export interface SectionHeadProps {
  /** The section's heading (an h2). */
  title: ReactNode;
  /** A muted number after the title (how many rows follow). */
  count?: ReactNode;
  /** An InfoTip after the title. */
  info?: ReactNode;
  /** A TextAction or a small Segment at the end. */
  action?: ReactNode;
  /** A sum that ends on the amount edge of the rows below. */
  total?: ReactNode;
  /** Colours `total`: positive green, negative red; default the text colour. */
  totalTone?: 'positive' | 'negative';
  /** Folding: the title becomes the button; the app shows or hides the group. */
  fold?: { open: boolean; onToggle: () => void; controls?: string };
  /** 22 instead of 16 (a page's main lists). */
  large?: boolean;
  /** A symbol before the title, as tall as its line (the head keeps its height). */
  icon?: IconLike;
  /** A Status after the title ("live", "3 offen"), in the title's line: the head keeps its height
   *  and the count stays on the title's baseline. */
  status?: ReactNode;
  /** A short muted line under the title ("auf deiner Merkliste"); `count` is for numbers, a
   *  Banner for a standing note with its own surface. */
  hint?: ReactNode;
  id?: string;
  className?: string;
}

/** The heading over a box of rows or a part of a page, with an optional count, total, info tip,
 *  action or fold. */
export function SectionHead({ title, count, info, action, total, totalTone, fold, large, icon, status, hint, id, className }: SectionHeadProps) {
  const heading = (
    <>
      {icon != null && renderIcon(icon, 'ds-section__icon')}
      <span>{title}</span>
      {count != null && <span className="ds-count">{count}</span>}
      {status != null && <span className="ds-section__status">{status}</span>}
    </>
  );
  return (
    <div className={cx('ds-section', large && 'ds-section--lg', className)}>
      <h2 id={id}>
        {fold ? (
          <button type="button" className="ds-section__fold" aria-expanded={fold.open} aria-controls={fold.controls} onClick={fold.onToggle}>
            <Icon name="chevD" />
            {heading}
          </button>
        ) : heading}
        {info}
      </h2>
      {(total != null || action != null) && (
        <div className="ds-section__end">
          {action}
          {total != null && <span className="ds-section__total" data-tone={totalTone}>{total}</span>}
        </div>
      )}
      {hint != null && <p className="ds-section__hint">{hint}</p>}
    </div>
  );
}

export interface MonthHeadProps {
  /** The period's name ("März 2026"), an h2. */
  title: ReactNode;
  /** A muted number after the title (entries in the period). */
  count?: ReactNode;
  /** A muted figure at the end, in numeric digits (the period's sum). */
  side?: ReactNode;
  className?: string;
}

/** The month over its rows in a long dated list, with the number of entries and the month's sum;
 *  `DayHead` parts the days in it. */
export function MonthHead({ title, count, side, className }: MonthHeadProps) {
  return (
    <div className={cx('ds-monthhead', className)}>
      <h2>{title}</h2>
      {count != null && <span className="ds-count">{count}</span>}
      {side != null && <span className="ds-monthhead__side">{side}</span>}
    </div>
  );
}

export interface DayHeadProps {
  /** The day's name ("Heute", "Mo, 3. März"), an h3. */
  title: ReactNode;
  /** A muted figure at the end, in numeric digits (the day's sum). */
  sum?: ReactNode;
  className?: string;
}

/** The day over its rows in a long dated list, with the day's sum at the end. */
export function DayHead({ title, sum, className }: DayHeadProps) {
  return (
    <h3 className={cx('ds-dayhead', className)}>
      <span>{title}</span>
      {sum != null && <span className="ds-dayhead__sum">{sum}</span>}
    </h3>
  );
}

// ================================================================ Chips, tabs, segment, search

/** A row of chips. By default one line that scrolls sideways and bleeds to the page edge (inside
 *  `.ds-content`); `wrap` breaks into lines inside its box (a sheet, a group) without fade or
 *  bleed; `single` makes it a radio group (one chosen: `Chip selected` is `aria-checked`). */
const ChipSingle = createContext(false);

export interface ChipRowProps {
  /** The group's name for screen readers ("Filter"). */
  label: string;
  /** The chips. */
  children: ReactNode;
  /** Breaks into lines inside its box (a sheet, a group) instead of one scrolling line that bleeds to the page edge. */
  wrap?: boolean;
  /** A radio group: one chip chosen, `Chip selected` becomes aria-checked. */
  single?: boolean;
  className?: string;
}

/** The row that holds `Chip`s: it scrolls sideways or wraps, and with `single` it is a radio
 *  group. */
export function ChipRow({ label, children, wrap, single, className }: ChipRowProps) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollEdges(ref);
  return (
    <div className={cx('ds-chips-wrap', wrap && 'ds-chips-wrap--wrap')}>
      <div ref={ref} className={cx('ds-chips', !wrap && 'edge-fade', wrap && 'ds-chips--wrap', className)} role={single ? 'radiogroup' : 'group'} aria-label={label} data-single={single ? '' : undefined}><ChipSingle.Provider value={!!single}>{children}</ChipSingle.Provider></div>
    </div>
  );
}

export interface ChipProps {
  children: ReactNode;
  /** On (a filter applied): pressed, or checked in a `single` ChipRow. */
  selected?: boolean;
  /** A muted number after the text (matches of the filter). */
  count?: ReactNode;
  /** A symbol before the text. */
  icon?: IconLike;
  /** Opens a choice (a list sheet): a chevron after the text. */
  menu?: boolean;
  /** A removable chip (a recognised search word); the label names the action. */
  onRemove?: () => void;
  /** The remove button's name ("Entfernen: Migros"); needed with `onRemove`. */
  removeLabel?: string;
  /** Called on a press (toggle the filter, open the menu); ignored with `onRemove`. */
  onClick?: () => void;
}

/** A small button for a filter, a short choice or a removable search word, in a `ChipRow`. For
 *  actions use `Button`. */
export function Chip({ children, selected, count, icon, menu, onRemove, removeLabel, onClick }: ChipProps) {
  const removable = onRemove != null;
  const radio = useContext(ChipSingle) && !removable && !menu;
  return (
    <button
      type="button"
      className={cx('ds-chip', removable && 'ds-chip--remove')}
      role={radio ? 'radio' : undefined}
      aria-checked={radio ? !!selected : undefined}
      aria-pressed={removable || menu || radio ? undefined : !!selected}
      aria-haspopup={menu ? 'dialog' : undefined}
      aria-label={removable ? removeLabel : undefined}
      data-selected={(removable || menu) && selected ? '' : undefined}
      onClick={removable ? onRemove : onClick}
    >
      <span className="ds-chip__pill">
        {renderIcon(icon)}
        <span>{children}</span>
        {count != null && <span className="ds-chip__count">{count}</span>}
        {menu && <Icon name="chevD" />}
        {removable && <Icon name="x" />}
      </span>
    </button>
  );
}

/** Controls that switch within a page (a segment, tabs, chips, the search): an app router that
 *  runs page changes in a view transition skips it when the change comes from inside one of these
 *  (`if (from?.closest(IN_PAGE_SWITCH)) update(); else viewTransition(update)`). Head, segment and
 *  search stay; the list changes at once. */
export const IN_PAGE_SWITCH = '.ds-segment, .ds-tabs-wrap, .ds-chips-wrap, .ds-search';

export interface TabsItem { id: string; label: ReactNode; count?: ReactNode; href?: string }

/** A link component of the app's router (the same shape as DesignShell's LinkComponent). */
export type TabsLink = (props: { href: string; className: string; children: ReactNode; 'aria-current'?: 'page'; onClick?: () => void }) => ReactNode;

export interface TabsProps {
  /** The tabs: id, label, an optional muted count, and `href` on every item to make them route links. */
  items: TabsItem[];
  /** The id of the current tab. */
  value: string;
  /** Called with the tab's id on a press or arrow key; optional when the tabs are links. */
  onChange?: (id: string) => void;
  /** The tab list's (or nav's) name for screen readers. */
  label: string;
  /** The prefix of the tab ids (`${idBase}-${id}`) the panels name in aria-labelledby; default a generated id. */
  idBase?: string;
  /** The app router's link component for `href` items; default a plain <a>. */
  link?: TabsLink;
}

/** Text tabs for views (a tablist with arrow keys); the app renders the panel with
 *  role=tabpanel and aria-labelledby = `${idBase}-${id}`. When every item has an `href` the views
 *  are routes: a nav of links (the current one `aria-current="page"`, through `link` for the app's
 *  router), no tablist, `onChange` optional. */
export function Tabs({ items, value, onChange, label, idBase, link }: TabsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const auto = useId();
  const base = idBase ?? auto;
  useScrollEdges(ref);
  useEffect(() => {
    // Only the tab list scrolls (scrollIntoView would also scroll the page to the tabs).
    const list = ref.current;
    const tab = list?.querySelector<HTMLElement>('[aria-selected="true"], [aria-current]');
    if (!list || !tab) return;
    const l = list.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    if (t.left < l.left) list.scrollLeft += t.left - l.left;
    else if (t.right > l.right) list.scrollLeft += t.right - l.right;
  }, [value]);
  const key = (e: ReactKeyboardEvent) => {
    const i = items.findIndex((t) => t.id === value);
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
    if (next == null) return;
    e.preventDefault();
    const t = items[(next + items.length) % items.length];
    if (!t) return;
    onChange?.(t.id);
    requestAnimationFrame(() => document.getElementById(`${base}-${t.id}`)?.focus());
  };
  const inner = (t: TabsItem) => (
    <span className="ds-tabs__label">
      <span data-label={typeof t.label === 'string' ? t.label : undefined}>{t.label}</span>
      {t.count != null && <span className="ds-tabs__count">{t.count}</span>}
    </span>
  );
  if (items.length > 0 && items.every((t) => t.href != null)) {
    return (
      <nav className="ds-tabs-wrap" aria-label={label}>
        <div ref={ref} className="ds-tabs edge-fade">
          {items.map((t) => {
            const current = t.id === value ? ('page' as const) : undefined;
            const click = onChange ? () => onChange(t.id) : undefined;
            return link
              ? <Fragment key={t.id}>{link({ href: t.href ?? '', className: 'ds-tabs__tab', children: inner(t), 'aria-current': current, onClick: click })}</Fragment>
              : <a key={t.id} href={t.href} className="ds-tabs__tab" aria-current={current} onClick={click}>{inner(t)}</a>;
          })}
        </div>
      </nav>
    );
  }
  return (
    <div className="ds-tabs-wrap">
      <div ref={ref} className="ds-tabs edge-fade" role="tablist" aria-label={label} onKeyDown={key}>
        {items.map((t) => (
          <button key={t.id} id={`${base}-${t.id}`} type="button" role="tab" className="ds-tabs__tab" aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} onClick={() => onChange?.(t.id)}>
            {inner(t)}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface SegmentProps<T extends string> {
  /** The options. `disabled` greys one out (not choosable); `testId` lands on its button as
   *  data-testid; `count`: a number after the label, muted ("Alle 2"), part of the option's name;
   *  `icon`: a symbol before the word (with `stacked` above it). */
  options: Array<{ value: T; label: ReactNode; count?: ReactNode; disabled?: boolean; testId?: string; icon?: IconLike }>;
  /** null: nothing chosen yet (no thumb, no option pressed; a yes/no question still open). */
  value: T | null;
  /** Called with the chosen option's value; the view switches at once. */
  onChange: (value: T) => void;
  /** The group's name for screen readers ("Zeitraum"). */
  label: string;
  /** In a section head: smaller pill, same 44 target. */
  small?: boolean;
  /** Beside a label (a figure's period): --ds-control-sm high and as wide as its words, on the
   *  phone too. */
  inline?: boolean;
  /** Many options (up to 7): tighter, almost edge to edge below 360. */
  wide?: boolean;
  /** The choice shows but cannot change (while a change is saved, for readers without the right). */
  disabled?: boolean;
  /** Over a photo, a canvas or a map (a stage): an opaque raised track with a shadow and a tinted
   *  thumb, so the words read (AA) on any background, light, dark or colourful. */
  floating?: boolean;
  /** The option's icon (20) over a 14 word, --ds-control-lg high (a format, a tool). */
  stacked?: boolean;
  className?: string;
}

// Every segment that needs its thumb placed waits for one frame: all reads first, then all writes,
// so a page showing several segments at once lays out once, not once per segment.
const segmentQueue = new Map<HTMLElement, number>();
let segmentFrame = 0;
function flushSegments(): void {
  segmentFrame = 0;
  const reads: Array<[HTMLElement, number, number]> = [];
  for (const [el, index] of segmentQueue) {
    if (!el.isConnected) continue;
    const btn = el.querySelectorAll<HTMLElement>('.ds-segment__option')[index];
    if (!btn) continue;
    const inset = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    reads.push([el, btn.offsetLeft - inset, btn.offsetWidth]);
  }
  segmentQueue.clear();
  const first: HTMLElement[] = [];
  for (const [el, x, w] of reads) {
    el.style.setProperty('--ds-seg-x', `${x}px`);
    el.style.setProperty('--ds-seg-w', `${w}px`);
    if (!el.hasAttribute('data-placed')) first.push(el);
  }
  // The first place is taken without a glide; from the next frame on the thumb glides
  if (first.length && typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => { for (const el of first) el.setAttribute('data-placed', ''); });
  else for (const el of first) el.setAttribute('data-placed', '');
}
function queueSegment(el: HTMLElement, index: number): void {
  segmentQueue.set(el, index);
  if (typeof requestAnimationFrame === 'undefined') { flushSegments(); return; }
  if (!segmentFrame) segmentFrame = requestAnimationFrame(flushSegments);
}

/** Two to seven short options side by side with a sliding thumb: a view, a period or a short
 *  answer. Longer lists take `Select` or a `ListSheet`. */
export function Segment<T extends string>({ options, value, onChange, label, small, inline, wide, disabled, floating, stacked, className }: SegmentProps<T>) {
  const found = options.findIndex((o) => o.value === value);
  const index = Math.max(0, found);
  const style: Vars = { '--ds-seg-n': options.length, '--ds-seg-i': index };
  const track = useRef<HTMLDivElement>(null);
  // Options may differ in width (a phone sizes them by their words): the thumb takes the chosen
  // option's measured place; without script it falls back to equal parts.
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const place = () => queueSegment(el, index);
    place();
    // jsdom and old engines: no observer (tests render the segment all the same)
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(place);
    ro.observe(el);
    for (const b of el.querySelectorAll('.ds-segment__option')) ro.observe(b);
    return () => ro.disconnect();
  }, [index, options.length]);
  return (
    <div ref={track} className={cx('ds-segment', small && 'ds-segment--sm', inline && 'ds-segment--inline', wide && 'ds-segment--wide', floating && 'ds-segment--floating', stacked && 'ds-segment--stacked', className)} role="group" aria-label={label} aria-disabled={disabled || undefined} data-empty={found < 0 ? '' : undefined} style={style}>
      <span className="ds-segment__thumb" aria-hidden="true" />
      {options.map((o) => (
        <button key={o.value} type="button" className="ds-segment__option" aria-pressed={o.value === value} disabled={disabled || o.disabled} data-value={o.value} data-testid={o.testId} onClick={() => onChange(o.value)}>{renderIcon(o.icon)}<span className="ds-segment__label">{o.label}{o.count != null && <> <span className="ds-segment__count">{o.count}</span></>}</span></button>
      ))}
    </div>
  );
}

export interface SearchProps {
  /** The search text (controlled). */
  value: string;
  /** Called with the new text on every keystroke, and with "" on clear or cancel. */
  onChange: (value: string) => void;
  /** Placeholder as a sentence ("Search documents"); also the field's and the search landmark's name. */
  placeholder: string;
  /** The clear button's name ("Löschen"); the button shows while there is text. */
  clearLabel: string;
  /** Shows a cancel text button while focused (iOS); its word. */
  cancelLabel?: string;
  /** Called after cancel cleared the text and left the field. */
  onCancel?: () => void;
  /** Sticks to the top of the scrolling page, on the page tone. */
  sticky?: boolean;
  /** Called when the field gets focus. */
  onFocus?: () => void;
  /** More attributes for the <input> (name, autoFocus, data-testid); they win over the defaults. */
  inputProps?: InputHTMLAttributes<HTMLInputElement>;
}

/** The search field over a list, with a clear button; `sticky` keeps it under the top bar. */
export function Search({ value, onChange, placeholder, clearLabel, cancelLabel, onCancel, sticky, onFocus, inputProps }: SearchProps) {
  const input = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  return (
    <div className={cx('ds-search', sticky && 'ds-search--sticky')} role="search" aria-label={placeholder}>
      <div className="ds-search__box">
        <label className="ds-search__field">
          <Icon name="search" />
          <input
            ref={input}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            value={value}
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => { setFocused(true); onFocus?.(); }}
            onBlur={() => setFocused(false)}
            {...inputProps}
          />
        </label>
        {value !== '' && (
          <button type="button" className="ds-search__clear" aria-label={clearLabel} onClick={() => { onChange(''); input.current?.focus(); }}>
            <Icon name="xCircle" />
          </button>
        )}
      </div>
      {cancelLabel && (focused || value !== '') && (
        <button type="button" className="ds-search__cancel" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(''); input.current?.blur(); onCancel?.(); }}>
          {cancelLabel}
        </button>
      )}
    </div>
  );
}

// ================================================================ Fields

export interface FieldFrame {
  /** The visible label above the field (also its accessible name); never only a placeholder. */
  label: ReactNode;
  /** A sentence under the field that helps to fill it ("Komma oder Punkt, beides geht."). */
  help?: ReactNode;
  /** The error under the field, a sentence with the way out ("Bitte einen Betrag eingeben."); it
   *  replaces the help, marks the field invalid and is linked to it (aria-describedby). */
  error?: ReactNode;
  /** Classes on the field's frame (its width in a layout); never a look of its own. */
  className?: string;
}

/** The field frame of every input: the label on top (`<label for={id}>`, id `${id}-label`), the
 *  control, then the help (`${id}-help`) or the error (`${id}-error`, with an icon). For an app's
 *  own control in the module's look: give the control `id`, `aria-describedby` and
 *  `aria-invalid` by those ids. data-keyboard-reveal: with the soft keyboard up, the label, the
 *  field and its help or error are scrolled above it together (keyboard module). */
export function FieldShell({ id, label, help, error, className, children }: FieldFrame & { id: string; children: ReactNode }) {
  return (
    <div className={cx('ds-field', className)} data-keyboard-reveal="">
      <label className="ds-field__label" htmlFor={id} id={`${id}-label`}>{label}</label>
      {children}
      {help != null && !error && <p className="ds-field__help" id={`${id}-help`}>{help}</p>}
      {shown(error) && <p className="ds-field__error" id={`${id}-error`}><Icon name="alert" />{error}</p>}
    </div>
  );
}

/** ids for aria-describedby, the app's own kept (it is added, never replaced). */
function joinIds(...ids: Array<string | false | null | undefined>): string | undefined {
  const out = ids.filter(Boolean).join(' ');
  return out || undefined;
}

export type FieldProps = FieldFrame & InputHTMLAttributes<HTMLInputElement> & {
  /** A unit inside the field's end (number fields: "CHF", "%"); read with the field. */
  unit?: ReactNode;
  /** A button at the field's end on the same line (Add, Search): a Button size="compact". */
  action?: ReactNode;
  /** `type="number"` only: the locale the typed text is read in (default de-CH). */
  locale?: string;
};

/** The input of `Field type="number"`: no native number input (it drops a typed comma: "12,5"
 *  became 125 and "1'234.50" nothing). A text input with the decimal keypad; the app's handlers
 *  get the event with `target.value` as the plain number text ("12.5", "" when it is no number),
 *  as a native number input gives it, while the field keeps what was typed. Prefer `NumberField`
 *  (a number in, a number out). */
function DecimalInput({ locale, value, onChange, onBlur, onInput, inputMode, type: _type, min: _min, max: _max, step: _step, ...rest }: InputHTMLAttributes<HTMLInputElement> & { locale?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const plain = (text: string) => { const n = parseNumber(text, locale); return n === undefined ? '' : String(n); };
  const wrap = <E extends { currentTarget: HTMLInputElement }>(e: E): E => {
    const el = e.currentTarget;
    const text = el.value;
    const target = new Proxy(el, {
      get(t, k) {
        if (k === 'value') return plain(text);
        if (k === 'valueAsNumber') { const n = parseNumber(text, locale); return n === undefined ? Number.NaN : n; }
        const v: unknown = Reflect.get(t, k);
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
      set(t, k, v) { return Reflect.set(t, k, v); },
    });
    return Object.create(e, { target: { value: target }, currentTarget: { value: target } }) as E;
  };
  let shown: string | undefined;
  if (value !== undefined) {
    const v = value == null ? '' : String(value);
    const same = draft != null && (plain(draft) === '' ? v === '' : Number(plain(draft)) === Number(v));
    shown = same ? draft! : v;
  }
  const text = shown ?? draft ?? '';
  const bad = text.trim() !== '' && parseNumber(text, locale) === undefined;
  return (
    <input {...rest} type="text" inputMode={inputMode ?? 'decimal'} autoComplete={rest.autoComplete ?? 'off'} value={shown}
      aria-invalid={rest['aria-invalid'] ?? (bad || undefined)}
      onChange={(e) => { setDraft(e.currentTarget.value); onChange?.(wrap(e)); }}
      onInput={onInput && ((e) => onInput(wrap(e)))}
      onBlur={onBlur && ((e) => onBlur(wrap(e)))} />
  );
}

/** A native input in the field frame: label, input, help or error, `unit`, `action`. With
 *  `type="number"` it is a text input with the decimal keypad (since v1.32): `min`, `max` and
 *  `step` are dropped, so nothing checks or clamps the range. An app with bounds checks them
 *  itself (an `error` while out of range, clamp or refuse on save), or takes `Stepper` (stops at
 *  `min`/`max`) or `Slider`. Prefer `NumberField` for numbers. */
export function Field({ label, help, error: ownError, unit, action, className, id, locale, ...input }: FieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const error = useFieldError(input.name, ownError);
  const described = joinIds(error ? `${fid}-error` : help ? `${fid}-help` : undefined, unit != null && `${fid}-unit`, input['aria-describedby']);
  const own = { id: fid, ...input, 'aria-invalid': input['aria-invalid'] ?? (error ? true : undefined), 'aria-describedby': described };
  const control = (
    <div className="ds-field__control">
      {input.type === 'number' ? <DecimalInput locale={locale} {...own} /> : <input {...own} />}
      {unit != null && <span className="ds-field__unit" id={`${fid}-unit`}>{unit}</span>}
    </div>
  );
  return (
    <FieldShell id={fid} label={label} help={help} error={error} className={className}>
      {action != null ? <div className="ds-field__line">{control}<div className="ds-field__action">{action}</div></div> : control}
    </FieldShell>
  );
}

export type NumberFieldProps = FieldFrame & Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'inputMode' | 'min' | 'max' | 'step'> & {
  /** The number, null when the field is empty. */
  value: number | null;
  /** Every typed text that is a number (null when emptied); text that is no number is not passed
   *  on: the value stays the last good one and the field shows `invalidText`. */
  onChange: (value: number | null) => void;
  /** The unit inside the field's end ("CHF", "%", "kg"); read with the field. */
  unit?: ReactNode;
  /** A compact button at the field's end on the same line. */
  action?: ReactNode;
  /** Fraction digits shown at least once the field is left (2 for an amount: "12’500.50"). Typed
   *  digits beyond them stay: the field never rounds. */
  decimals?: number;
  /** The locale the text is read and written in (default de-CH, "1’234.50"). Every keyboard's
   *  decimal mark is read: "1234,50", "1.234,50", "1'234.50" (`parseNumber`). */
  locale?: string;
  /** Whole numbers only: the digit keypad, a decimal is no number. */
  integer?: boolean;
  /** Group the thousands once the field is left (default true); false for years and codes
   *  ("1985", not "1’985"). */
  grouping?: boolean;
  /** The error under the field while the text is no number ("Bitte eine Zahl eingeben."). */
  invalidText?: ReactNode;
};

/** A number or amount field (Paket A, 2026-12): a text input with the decimal keypad, never the
 *  native number input. It reads de-CH and de-DE input alike, shows the number grouped once the
 *  field is left ("12’500.50") and keeps what is typed while it is typed. A number in, a number out.
 *  It takes no `min`/`max`/`step` and never clamps: the app checks a range (an `error`) itself. */
export function NumberField({ value, onChange, decimals = 0, locale = 'de-CH', integer, grouping = true, invalidText, error, onBlur, onFocus, id, ...rest }: NumberFieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const fmt = (v: number | null) => (v == null ? '' : formatNumberInput(v, { locale, decimals, grouping }));
  const [text, setText] = useState(() => fmt(value));
  const [bad, setBad] = useState(false);
  const read = (t: string): number | null | undefined => {
    if (!t.trim()) return null;
    const n = parseNumber(t, locale);
    return n === undefined || (integer && !Number.isInteger(n)) ? undefined : n;
  };
  // A value from outside (a reset, a save elsewhere) replaces the text unless the text says it already
  const last = useRef(value);
  if (last.current !== value) {
    last.current = value;
    const typed = read(text);
    if (typed !== value) { setText(fmt(value)); setBad(false); }
  }
  // Text that is no number blocks a Form's (or a native form's) submit
  const input = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = document.getElementById(fid);
    input.current = el;
    if (el instanceof HTMLInputElement) el.setCustomValidity(bad ? (typeof invalidText === 'string' ? invalidText : 'invalid') : '');
  }, [fid, bad, invalidText]);
  // A reset button: text that was no number goes, the value shows again
  const valueNow = useRef(value);
  valueNow.current = value;
  useFormReset(input, () => { setText(fmt(valueNow.current)); setBad(false); });
  return (
    <Field {...rest} id={fid} type="text" inputMode={integer ? 'numeric' : 'decimal'} autoComplete={rest.autoComplete ?? 'off'} value={text}
      error={error ?? (bad ? invalidText : undefined)} aria-invalid={error || bad ? true : undefined}
      onFocus={onFocus}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const n = read(t);
        setBad(n === undefined);
        if (n !== undefined && n !== value) { last.current = n; onChange(n); }
      }}
      onBlur={(e) => {
        const n = read(text);
        if (n !== undefined) setText(fmt(n));
        onBlur?.(e);
      }} />
  );
}

export interface AddFieldProps {
  /** The field's label (also its accessible name). */
  label: ReactNode;
  /** A muted example in the empty field ("Milch, Brot …"). */
  placeholder?: string;
  /** The Add button's word ("Hinzufügen"). */
  addLabel: string;
  /** Called with the trimmed text on Enter or the button; a rejected promise keeps (or brings back) the text. */
  onAdd: (text: string) => void | Promise<void>;
  /** The draft text (controlled, with `onChange`); default: the field keeps its own. */
  value?: string;
  /** Called with the draft on every keystroke and when the field empties. */
  onChange?: (text: string) => void;
  /** Empties at once and takes the next entry while `onAdd` runs; without it the button shows busy until it is done. */
  optimistic?: boolean;
  /** The label only for screen readers (a list with its own heading). */
  hideLabel?: boolean;
  className?: string;
}

/** A field with an Add button on its line (a shopping item, a tag): Enter or the button adds the
 *  trimmed text and empties the field; the button is off while the field is empty. `value` and
 *  `onChange` make it controlled (a draft kept per list by the app). `optimistic`: the field
 *  empties at once and takes the next entry while `onAdd` runs; if it fails (rejects) the text
 *  comes back, unless something new was typed meanwhile. */
export function AddField({ label, placeholder, addLabel, onAdd, value, onChange, optimistic, hideLabel, className }: AddFieldProps) {
  const [own, setOwn] = useState('');
  const text = value ?? own;
  const latest = useRef(text);
  latest.current = text;
  const setText = (t: string) => { latest.current = t; if (value === undefined) setOwn(t); onChange?.(t); };
  const [busy, setBusy] = useState(false);
  const add = async () => {
    const entry = text.trim();
    if (!entry || (busy && !optimistic)) return;
    if (optimistic) {
      setText('');
      try { await onAdd(entry); } catch (err) { if (latest.current === '') setText(entry); throw err; }
      return;
    }
    setBusy(true);
    try { await onAdd(entry); setText(''); } finally { setBusy(false); }
  };
  const run = () => { add().catch(() => { /* the app reports the failure (toast); the text is back */ }); };
  return (
    <Field label={label} placeholder={placeholder} value={text} enterKeyHint="done" className={cx(hideLabel && 'ds-field--hidelabel', className)}
      onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } }}
      action={<Button variant="primary" size="compact" icon="plus" busy={busy} disabled={!text.trim()} onClick={run}>{addLabel}</Button>} />
  );
}

export interface StepperProps {
  /** The current number. */
  value: number;
  /** The lowest value; the minus button stops there (default no limit). */
  min?: number;
  /** The highest value; the plus button stops there (default no limit). */
  max?: number;
  /** How much one press changes the value (default 1); the result snaps to the step. */
  step?: number;
  /** Called with the new value after a press. */
  onChange: (value: number) => void;
  /** The group's name for screen readers ("Portionen"). */
  label: string;
  /** Writes the value ("3 Portionen"); default the bare number. */
  text?: (value: number) => ReactNode;
  /** The minus button's name ("Weniger"). */
  less: string;
  /** The plus button's name ("Mehr"). */
  more: string;
  /** Both buttons off (the value still shows). */
  disabled?: boolean;
  className?: string;
}

/** − value + on its own (out of the Slider): 44 targets, the value between them; fits a section
 *  head's action or a row's end. `text` writes the value ("3 Portionen"). At min or max the button
 *  is aria-disabled, not disabled: it keeps the focus (a disabled button drops it to the page). */
export function Stepper({ value, min = -Infinity, max = Infinity, step = 1, onChange, label, text, less, more, disabled, className }: StepperProps) {
  const set = (v: number) => onChange(snapValue(v, Number.isFinite(min) ? min : v, Number.isFinite(max) ? max : v, step));
  return (
    <div className={cx('ds-stepper', className)} role="group" aria-label={label}>
      <button type="button" className="ds-slider-field__step" aria-label={less} disabled={disabled} aria-disabled={value <= min || undefined} onClick={() => { if (value > min) set(value - step); }}><Icon name="minus" /></button>
      <output className="ds-stepper__value" aria-live="polite">{text ? text(value) : value}</output>
      <button type="button" className="ds-slider-field__step" aria-label={more} disabled={disabled} aria-disabled={value >= max || undefined} onClick={() => { if (value < max) set(value + step); }}><Icon name="plus" /></button>
    </div>
  );
}

/** A labelled text field of several lines with help or error text, as `Field` for one line. */
export function TextArea({ label, help, error: ownError, className, id, ...area }: FieldFrame & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const auto = useId();
  const fid = id ?? auto;
  const error = useFieldError(area.name, ownError);
  return (
    <FieldShell id={fid} label={label} help={help} error={error} className={className}>
      <textarea id={fid} {...area} aria-invalid={area['aria-invalid'] ?? (error ? true : undefined)} aria-describedby={joinIds(error ? `${fid}-error` : help ? `${fid}-help` : undefined, area['aria-describedby'])} />
    </FieldShell>
  );
}

export type SelectProps = FieldFrame & SelectHTMLAttributes<HTMLSelectElement> & {
  /** The label only for screen readers (a filter row with its own heading). */
  hideLabel?: boolean;
  /** Without the field frame's label line, help and error: a select in a filter row or a table
   *  head; the label becomes its aria-label. Same height, border and chevron. */
  bare?: boolean;
};

/** The native select in the field frame: as high as a `Field`, the module's chevron, the system
 *  picker (the wheel on iOS). Options as children (`<option>`, `<optgroup>`). For many or rich
 *  options use `SelectField` with a `ListSheet`. */
export function Select({ label, help, error: ownError, hideLabel, bare, className, id, children, ...select }: SelectProps) {
  const auto = useId();
  const fid = id ?? auto;
  const error = useFieldError(select.name, ownError);
  const control = (
    <div className="ds-field__control ds-field__control--select">
      <select id={fid} className="ds-input" aria-label={bare && typeof label === 'string' ? label : undefined} {...select} aria-invalid={select['aria-invalid'] ?? (error ? true : undefined)} aria-describedby={joinIds(!bare && error ? `${fid}-error` : !bare && help ? `${fid}-help` : undefined, select['aria-describedby'])}>{children}</select>
      <Icon name="chevD" className="ds-field__chev" />
    </div>
  );
  if (bare) return <div className={cx('ds-select-bare', className)}>{control}</div>;
  return (
    <FieldShell id={fid} label={label} help={help} error={error} className={cx(hideLabel && 'ds-field--hidelabel', className)}>
      {control}
    </FieldShell>
  );
}

/** A choice that opens a list sheet: looks like a field, is a button. Give `options` (the list
 *  sheet's) and `value` is the chosen key whose label shows ("Rechnung", never "rechnung"); without
 *  them `value` is what shows. The button's name is the label and the shown value ("Art,
 *  Rechnung"); help and error are linked to it. */
export function SelectField({ label, value, options, placeholder, onOpen, help, error: ownError, className, id, name, disabled }: FieldFrame & {
  /** The field's name in a `Form`: its error by this name shows here. */
  name?: string;
  /** The chosen value: its option's value (with `options`) or the words to show. */
  value?: ReactNode;
  /** The choices, when the field shows the chosen one's label by value. */
  options?: readonly { value: string; label: ReactNode }[];
  /** Shown muted while nothing is chosen ("Kategorie wählen"). */
  placeholder?: ReactNode;
  /** Opens the app's choice: a ListSheet on a phone, a menu or sheet on a desktop. */
  onOpen: () => void;
  /** The button's id (a label elsewhere, tests). */
  id?: string;
  /** Shows the value but cannot be opened. */
  disabled?: boolean;
}) {
  const auto = useId();
  const fid = id ?? auto;
  const error = useFieldError(name, ownError);
  const words = options ? options.find((o) => o.value === value)?.label : value;
  const empty = words == null || words === '';
  return (
    <FieldShell id={fid} label={label} help={help} error={error} className={className}>
      <button id={fid} type="button" className="ds-field__select" aria-haspopup="dialog" disabled={disabled}
        aria-labelledby={`${fid}-label ${fid}-value`} aria-describedby={error ? `${fid}-error` : help != null ? `${fid}-help` : undefined} aria-invalid={error ? true : undefined}
        onClick={onOpen}>
        <span id={`${fid}-value`} data-placeholder={empty ? '' : undefined}>{empty ? placeholder : words}</span>
        <Icon name="chevD" />
      </button>
    </FieldShell>
  );
}

export interface ChoiceCard<T extends string> {
  value: T;
  /** The picture: an image, an emoji, a colour swatch, a small preview (fills the square). */
  art?: ReactNode;
  /** A line icon instead of a picture: in icon size over the word, no picture area (F144). */
  icon?: IconLike;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}

/** A choice with pictures (a format, a symbol, a colour): a radio group of tiles in 2 to 4
 *  columns, arrow keys move the choice, the chosen tile tinted with a check. `ratio` sets the
 *  picture's shape (default 1, square). `dense`: many small pictures (24 emojis, 8 colours) as
 *  many tiles a row as fit, each a finger wide (48), the label read out but not shown. */
export type ChoiceCardsProps<T extends string> = {
  /** The radio group's name for screen readers ("Format"). */
  label: string;
  /** The tiles: value, picture (`art`) or `icon`, label, an optional hint, disabled. */
  options: ChoiceCard<T>[];
  /** The chosen tile's value; null while nothing is chosen. */
  value: T | null;
  /** Tiles per row (default 3); ignored with `dense`. */
  columns?: 2 | 3 | 4;
  /** The picture's width to height (default 1, square; 16 / 9 for a wide preview). */
  ratio?: number;
  /** Many small pictures, the word read out only (48 a tile). */
  dense?: boolean;
  /** Small tiles (64) with the word shown: four short choices ("2 Min", "1 Std") in a phone sheet;
   *  a hint there is 12 and may wrap (F137). */
  compact?: boolean;
  /** The field's name in a `Form`: its error by this name shows under the tiles. */
  name?: string;
  /** The error under the tiles ("Bitte ein Format wählen."). */
  error?: ReactNode;
  className?: string;
} & (
  /** A second tap on the chosen tile clears the choice (value null): an optional answer. */
  | {
    /** A second tap on the chosen tile clears the choice (value null): an optional answer. */
    allowEmpty: true;
    /** Called with the tapped tile's value, or null when the chosen tile is tapped again. */
    onChange: (value: T | null) => void;
  }
  | {
    /** A second tap on the chosen tile clears the choice (value null): an optional answer. */
    allowEmpty?: false;
    /** Called with the tapped tile's value. */
    onChange: (value: T) => void;
  }
);

/** A line icon given as `art` (`art={<Icon name="timer" />}`) is drawn as `icon`, in icon size: a
 *  picture fills the square, a line icon at that size became a 75 pt glyph. */
function isIconArt(art: ReactNode): boolean {
  return isValidElement(art) && art.type === Icon;
}

/** A choice of one option as tiles with a picture or icon (a format, a symbol, a colour), for a
 *  choice that is easier seen than read. */
export function ChoiceCards<T extends string>(props: ChoiceCardsProps<T>) {
  const { label, options, value, columns = 3, ratio, dense, compact, className } = props;
  const onChange = props.onChange as (value: T | null) => void;
  const tap = (v: T) => onChange(props.allowEmpty && v === value ? null : v);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const current = options.findIndex((o) => o.value === value);
  const focusable = enabled.includes(current) ? current : enabled[0] ?? 0;
  const id = useId();
  const error = useFieldError(props.name, props.error);
  const move = (from: number, step: number) => {
    const at = enabled.indexOf(from);
    const next = enabled[(at + step + enabled.length) % enabled.length];
    const option = next == null ? undefined : options[next];
    if (next == null || !option) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };
  const style: Vars = { '--ds-choice-cols': columns, ...(ratio ? { '--ds-choice-ratio': ratio } : {}) };
  const tiles = (
    <div className={cx('ds-choices', dense && 'ds-choices--dense', compact && 'ds-choices--compact', className)} role="radiogroup" aria-label={label} aria-invalid={shown(error) || undefined} aria-describedby={shown(error) ? `${id}-error` : undefined} style={style}>
      {options.map((o, i) => (
        <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" className="ds-choice" aria-checked={o.value === value} disabled={o.disabled} tabIndex={i === focusable ? 0 : -1} data-value={o.value}
          onClick={() => tap(o.value)}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
            if (step) { e.preventDefault(); move(i, step); }
          }}>
          {o.icon != null || isIconArt(o.art) ? <span className="ds-choice__icon" aria-hidden="true">{o.icon != null ? renderIcon(o.icon) : o.art}</span> : <span className="ds-choice__art" aria-hidden="true">{o.art}</span>}
          <span className="ds-choice__label">{o.label}</span>
          {o.hint != null && <span className="ds-choice__hint">{o.hint}</span>}
          {o.value === value && <Icon name="check" className="ds-choice__check" />}
        </button>
      ))}
    </div>
  );
  return shown(error) ? <>{tiles}<FieldMessage id={id} error={error} /></> : tiles;
}

export interface SliderProps extends FieldFrame {
  /** The saved value; a moved value shows until this follows it. */
  value: number;
  /** The track's lowest value. */
  min: number;
  /** The track's highest value. */
  max: number;
  /** The distance between choosable values (default 1); keys and −/+ move by one step. */
  step?: number;
  /** Every move while dragging or stepping (the value the slider shows). */
  onChange?: (v: number) => void;
  /** Once the gesture ends: on release, after the keys or −/+ rest, on blur. Save here. */
  onCommit?: (v: number) => void;
  /** The value as words (the big value next to the label and aria-valuetext); default `format`. */
  valueText?: string;
  /** Formats a value for the value and the scale ("2 %", "CHF 500"). */
  format?: (v: number) => string;
  /** Scale values under the track: true for round ones from min to max, or the values. */
  scale?: boolean | number[];
  /** A marked value on the track and the scale (the standard or the advice). */
  mark?: number;
  /** −/+ buttons for fine steps, with their spoken names. */
  stepper?: { less: string; more: string };
  /** Shows the value but cannot be moved. */
  disabled?: boolean;
  id?: string;
  /** The field's name in a `Form`: its error by this name shows here. */
  name?: string;
}

/** Commit after the keys or the −/+ buttons rest this long. */
export const SLIDER_COMMIT_MS = 400;
/** How long a committed value stays shown when `value` does not follow (a save that failed). */
export const SLIDER_HOLD_MS = 4000;

/**
 * A slider with its value next to the label and a scale under the track. The value lives in the
 * slider while it moves and is committed when the gesture ends; it stays shown until `value`
 * follows, so a save that answers later never jumps back. A tap on the track sets the value once;
 * on touch, a gesture the page takes for scrolling sets nothing.
 */
export function Slider({ label, value, min, max, step = 1, onChange, onCommit, valueText, format, scale, mark, stepper, help, error: ownError, className, disabled, id, name }: SliderProps) {
  const auto = useId();
  const fid = id ?? auto;
  const error = useFieldError(name, ownError);
  const [draft, setDraft] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const live = useRef({ draft, value, onChange, onCommit });
  live.current = { draft, value, onChange, onCommit };
  const gesture = useRef<{ pointer: number; touch: boolean; start: number | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const knob = useRef<HTMLDivElement>(null);
  const sent = useRef<number | null>(null);
  const shown = draft ?? value;
  const fmt = (v: number) => (format ? format(v) : String(v));
  const text = draft == null && valueText != null ? valueText : fmt(shown);

  // The parent's value followed (or changed from elsewhere): show it, unless a gesture runs.
  useEffect(() => {
    sent.current = null;
    if (!gesture.current) setDraft(null);
  }, [value]);
  useEffect(() => () => (clearTimeout(timer.current), clearTimeout(hold.current)), []);

  const move = (v: number) => {
    if (v === (live.current.draft ?? live.current.value)) return;
    live.current.draft = v;
    setDraft(v);
    live.current.onChange?.(v);
  };
  const commit = () => {
    clearTimeout(timer.current);
    const v = live.current.draft;
    if (v == null) return;
    if (v !== live.current.value && v !== sent.current) {
      sent.current = v;
      live.current.onCommit?.(v);
    }
    clearTimeout(hold.current);
    hold.current = setTimeout(() => { if (!gesture.current) setDraft(null); }, SLIDER_HOLD_MS);
    if (v === live.current.value) setDraft(null);
  };
  const later = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(commit, SLIDER_COMMIT_MS);
  };
  const at = (x: number) => {
    const el = knob.current!;
    const r = el.getBoundingClientRect();
    const thumb = el.querySelector<HTMLElement>('.ds-slider__thumb')?.offsetWidth ?? 0;
    return sliderValueAt(x, r.left, r.width, thumb, min, max, step);
  };

  const style: Vars = { '--ds-range': sliderFraction(shown, min, max) };
  const ticks = scale === true ? sliderTicks(min, max) : Array.isArray(scale) ? scale : null;
  const described = error ? `${fid}-error` : help ? `${fid}-help` : undefined;
  const nudge = (dir: 1 | -1) => {
    const v = snapValue(shown + dir * step, min, max, step);
    move(v);
    later();
  };
  return (
    <div className={cx('ds-field', 'ds-slider-field', className)} data-disabled={disabled || undefined}>
      <div className="ds-slider-field__head">
        <span className="ds-field__label" id={`${fid}-label`}>{label}</span>
        <span className="ds-slider-field__value" aria-hidden="true">{text}</span>
      </div>
      <div className="ds-slider-field__row">
        {stepper && (
          <button type="button" className="ds-slider-field__step" aria-label={stepper.less} disabled={disabled} aria-disabled={shown <= min || undefined} onClick={() => { if (shown > min) nudge(-1); }}><Icon name="minus" /></button>
        )}
        <div className="ds-slider-field__track">
          <div
            ref={knob}
            id={fid}
            className="ds-slider"
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-labelledby={`${fid}-label`}
            aria-describedby={described}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={shown}
            aria-valuetext={text}
            aria-disabled={disabled || undefined}
            aria-invalid={error ? true : undefined}
            data-dragging={dragging ? '' : undefined}
            style={style}
            onPointerDown={(e) => {
              if (disabled || e.button !== 0) return;
              e.currentTarget.focus({ preventScroll: true });
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
              gesture.current = { pointer: e.pointerId, touch: e.pointerType !== 'mouse', start: live.current.draft };
              clearTimeout(timer.current);
              setDragging(true);
              move(at(e.clientX));
            }}
            onPointerMove={(e) => {
              if (gesture.current?.pointer === e.pointerId) move(at(e.clientX));
            }}
            onPointerUp={(e) => {
              if (gesture.current?.pointer !== e.pointerId) return;
              gesture.current = null;
              setDragging(false);
              commit();
            }}
            onPointerCancel={(e) => {
              const g = gesture.current;
              if (g?.pointer !== e.pointerId) return;
              gesture.current = null;
              setDragging(false);
              // The page took the touch for a scroll: the tap sets nothing.
              setDraft(g.start);
              if (g.start == null) live.current.onChange?.(live.current.value);
            }}
            onKeyDown={(e) => {
              if (disabled) return;
              const v = sliderKey(e.key, shown, min, max, step);
              if (v == null) return;
              e.preventDefault();
              move(v);
              later();
            }}
            onBlur={commit}
          >
            <span className="ds-slider__track"><span className="ds-slider__fill" /></span>
            {mark != null && <span className="ds-slider__mark" style={{ '--ds-range': sliderFraction(mark, min, max) } as Vars} />}
            <span className="ds-slider__thumb" />
          </div>
          {ticks && (
            <div className="ds-slider__scale" aria-hidden="true">
              {ticks.map((t, i) => (
                <span key={t} style={{ '--ds-range': sliderFraction(t, min, max) } as Vars} data-edge={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : undefined} data-mark={t === mark || undefined}>{fmt(t)}</span>
              ))}
            </div>
          )}
        </div>
        {stepper && (
          <button type="button" className="ds-slider-field__step" aria-label={stepper.more} disabled={disabled} aria-disabled={shown >= max || undefined} onClick={() => { if (shown < max) nudge(1); }}><Icon name="plus" /></button>
        )}
      </div>
      {help != null && !error && <p className="ds-field__help" id={`${fid}-help`}>{help}</p>}
      {error != null && error !== false && error !== '' && <p className="ds-field__error" id={`${fid}-error`}><Icon name="alert" />{error}</p>}
    </div>
  );
}

// ================================================================ Buttons

/** primary: the main action (filled; the second accent with data-ds-accent2); text: a clear text
 *  button with a line (the second action on a tinted tile). On a tinted surface (SuggestCard,
 *  .ds-on-tint) a primary or tinted button is filled, a quiet or secondary one gets a line. */
export type ButtonVariant = 'primary' | 'ink' | 'secondary' | 'tinted' | 'quiet' | 'text' | 'danger' | 'danger-quiet';

type ButtonOwn = {
  /** `primary` is the one main action of a region (at most one); `secondary` (default) the others;
   *  `quiet` without a frame; `danger` for a destructive confirmation; `ink`/`tinted` as the brand asks. */
  variant?: ButtonVariant;
  /** `compact`: the field height, for a button beside a field or in a head; `small`: a row's end. */
  size?: 'compact' | 'small' | 'sm';
  /** As wide as its box: only a sheet's or a phone's single main action, never on a desktop page. */
  block?: boolean;
  /** An icon name (icons.json) or element before the words. */
  icon?: IconLike;
  /** While the action runs: a spinner instead of the icon, no second press, still focusable. */
  busy?: boolean;
  /** The words: a verb that says what happens ("Speichern", "Betrag übernehmen"). */
  children?: ReactNode;
};

/** `busy`: a spinner, and the button takes no second press (click, Enter, a form's submit) until
 *  busy ends; it stays focusable (aria-disabled) and is not dimmed. */
export function Button({ variant = 'secondary', size, block, icon, busy, className, children, type = 'button', onClick, ...rest }: ButtonOwn & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={cx('ds-btn', `ds-btn--${variant}`, size && `ds-btn--${size === 'sm' ? 'small' : size}`, block && 'ds-btn--block', (icon || busy) && children != null && 'ds-btn--lead', className)} aria-busy={busy || undefined} aria-disabled={busy || undefined} {...rest}
      onClick={(e) => { if (busy) { e.preventDefault(); return; } onClick?.(e); }}>
      {busy ? <Icon name="loader" className="ds-spin" /> : renderIcon(icon)}
      {children}
    </button>
  );
}

/** A link that looks like a `Button`: for an action that opens a page or an address. A press that
 *  changes something is a `Button`. */
export function ButtonLink({ variant = 'secondary', size, block, icon, className, children, ...rest }: Omit<ButtonOwn, 'busy'> & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={cx('ds-btn', `ds-btn--${variant}`, size && `ds-btn--${size === 'sm' ? 'small' : size}`, block && 'ds-btn--block', icon && children != null && 'ds-btn--lead', className)} {...rest}>
      {renderIcon(icon)}
      {children}
    </a>
  );
}

type TextActionOwn = {
  /** An icon name or element before the words. */
  icon?: IconLike;
  /** The muted text colour instead of the brand colour (a secondary action). */
  muted?: boolean;
  /** In a line of text: without the small optical shift at its start. */
  inline?: boolean;
  className?: string;
  /** The words: what happens ("Alle zeigen"). */
  children: ReactNode;
  /** Makes it a link (an <a>) to this URL; without it a button. */
  href?: string;
  /** Long words (an address, a file name) wrap at their spaces instead of shortening; the target
   *  stays 44 high (in a KeyValue value it wraps by itself). */
  wrap?: boolean;
  /** With `href`: opens in a new tab (target=_blank, rel=noopener noreferrer) with a small arrow after the words. */
  external?: boolean;
  /** With `href`: the link's target; default _blank with `external`. */
  target?: string;
  /** With `href`: the link's rel; default noopener noreferrer with `external`. */
  rel?: string;
};

/** TextAction's props: its own and a button's attributes. */
export type TextActionProps = TextActionOwn & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;

/** A text button in the brand colour (a link with `href`). Takes a button's attributes (disabled,
 *  type="submit", form, aria-*) and a ref (an anchor for a sheet or a menu): any element ref
 *  (`useRef<HTMLButtonElement>()` too). */
export const TextAction = forwardRef<HTMLElement, TextActionProps>(function TextAction({ icon, muted, inline, wrap, className, children, href, onClick, type = 'button', external, target, rel, ...rest }, ref) {
  const cls = cx('ds-textaction', muted && 'ds-textaction--muted', inline && 'ds-textaction--inline', wrap && 'ds-textaction--wrap', className);
  const inner = <>{renderIcon(icon)}<span>{children}</span>{external && href != null && <Icon name="arrowUpRight" className="ds-textaction__ext" />}</>;
  if (href != null) {
    return <a ref={ref as Ref<HTMLAnchorElement>} className={cls} href={href} target={target ?? (external ? '_blank' : undefined)} rel={rel ?? (external ? 'noopener noreferrer' : undefined)} onClick={onClick as unknown as MouseEventHandler<HTMLAnchorElement>} {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}>{inner}</a>;
  }
  return <button ref={ref as Ref<HTMLButtonElement>} type={type} className={cls} onClick={onClick} {...rest}>{inner}</button>;
});

/** A round icon button: 44 target, 36 visible (`size="sm"`: 32 visible), pressed state; for row
 *  ends, tool rows and floating controls. `label` is required (the accessible name). */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  /** The symbol: an icon name (icons.json) or an element. */
  icon: IconLike;
  /** The action's word, required and never empty: the accessible name and the tooltip ("Löschen"). */
  label: string;
  /** The symbol's colour: `accent` for the app's own action, `negative` for a destructive one. */
  tone?: 'neutral' | 'accent' | 'negative';
  /** A toggle's state (aria-pressed): shown as a filled circle while on. */
  pressed?: boolean;
  /** A filled circle at rest (a floating control over a picture or map). */
  filled?: boolean;
  /** `sm`: 32 visible, the target stays 44 (dense rows, a field's end). */
  size?: 'sm';
}>(
  function IconButton({ icon, label, tone, pressed, filled, size, className, type = 'button', ...rest }, ref) {
    return (
      <button ref={ref} type={type} className={cx('ds-iconbtn', tone && tone !== 'neutral' && `ds-iconbtn--${tone}`, filled && 'ds-iconbtn--filled', size === 'sm' && 'ds-iconbtn--sm', className)} aria-label={label} title={label} aria-pressed={pressed} {...rest}>
        {renderIcon(icon)}
      </button>
    );
  },
);

/**
 * A button that switches something on or off (a layer, a mode on a stage: "Möbliert", "Leitungen"):
 * `role="switch"` with `aria-checked`, the switch drawn at its end, the whole surface the target.
 * The state reads from the switch, never from the button's variant alone. `floating`: on a photo, a
 * canvas or a map (an opaque raised surface with a shadow, like Segment floating). For a setting in
 * a list use `Row toggle` or `SettingRow kind="switch"`.
 */
export function SwitchButton({ checked, onChange, children, icon, floating, size, disabled, className, onClick, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'children'> & {
  /** On or off (role switch, aria-checked). */
  checked: boolean;
  /** Called with the new state on a press; the app stores it (it takes effect at once, no Save). */
  onChange: (checked: boolean) => void;
  /** The words of what is switched ("Nur offene"). */
  children: ReactNode;
  /** An icon name or element before the words. */
  icon?: IconLike;
  /** Over a photo, canvas or map: an opaque raised button with a shadow. */
  floating?: boolean;
  /** `compact`: the field height; `small`: a row's end or a section head. */
  size?: 'compact' | 'small' | 'sm';
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} className={cx('ds-btn', 'ds-btn--secondary', 'ds-btn--switch', size && `ds-btn--${size === 'sm' ? 'small' : size}`, floating && 'ds-float', className)} {...rest} onClick={(e) => { onClick?.(e); if (!e.defaultPrevented) onChange(!checked); }}>
      {renderIcon(icon)}
      <span className="ds-btn__label">{children}</span>
      <span className="ds-switch" aria-hidden="true"><span /></span>
    </button>
  );
}

export interface CloseButtonProps {
  /** The button's name and tooltip ("Schliessen"). */
  label: string;
  /** Called on a press: close the sheet or panel. */
  onClick: () => void;
  className?: string;
}

/** The close button of sheets and panels: a filled round IconButton with ×. */
export function CloseButton({ label, onClick, className }: CloseButtonProps) {
  return <IconButton icon="x" label={label} filled onClick={onClick} className={cx('ds-closebtn', className)} />;
}

export interface ButtonRowProps {
  /** The buttons, the main one last. */
  children: ReactNode;
  /** Where the buttons sit from the tablet on: at the end (default) or the start. */
  align?: 'start' | 'end';
  className?: string;
}

/** The buttons under a form or a text, the main one last: side by side from the tablet on, one
 *  under the other on a phone. */
export function ButtonRow({ children, align = 'end', className }: ButtonRowProps) {
  return <div className={cx('ds-buttonrow', align === 'start' && 'ds-buttonrow--start', className)}>{children}</div>;
}

/** Fields side by side: the fields of a row share their top edge (label, field and help each on a
 *  row of their own), a help text under one moves nothing; one under the other on a phone. */
export function FieldRow({ children, className }: {
  /** The fields side by side (Field, NumberField, SelectField …); one under the other on a phone. */
  children: ReactNode;
  /** Classes on the row (its place in a layout). */
  className?: string;
}) {
  return <div className={cx('ds-fieldrow', className)}>{children}</div>;
}

export interface ActionBarProps {
  /** A line above the buttons (what comes next, a sum). */
  above?: ReactNode;
  /** Two or three buttons. */
  children: ReactNode;
  /** Hides the bar from the desk breakpoint on; the page shows the same actions in its head. */
  phoneOnly?: boolean;
  className?: string;
}

/** Detail pages: a slot above (what comes next) and two or three buttons, in the AppShell footer
 *  (from a page: `<PageFooter><ActionBar phoneOnly>…</ActionBar></PageFooter>`, DesignShell).
 *  `phoneOnly`: from the desk breakpoint the foot disappears; the page shows the same actions in
 *  its head (TopBar `tools`, Hero `actions`). */
export function ActionBar({ above, children, phoneOnly, className }: ActionBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  // The shell footer hides from the desk breakpoint by an attribute, never by :has()
  useLayoutEffect(() => (phoneOnly ? markAncestor(ref.current, '.app-shell-footer', 'data-phone-only') : undefined), [phoneOnly]);
  return (
    <div ref={ref} className={cx('ds-actionbar', phoneOnly && 'ds-actionbar--phone', className)}>
      {above != null && <div className="ds-actionbar__above">{above}</div>}
      <div className="ds-actionbar__buttons">{children}</div>
    </div>
  );
}

// ================================================================ Marks: badge, status, stamp

export interface BannerProps {
  /** The colour and role: negative is an alert (role alert), the others a status (default neutral). */
  tone?: 'neutral' | 'accent' | 'warning' | 'negative' | 'positive';
  /** The icon; default alert for negative and warning, check for positive, info otherwise. */
  icon?: IconLike;
  /** One control at the end (a TextAction: retry, open). */
  action?: ReactNode;
  /** The notice, a sentence or two. */
  children: ReactNode;
  className?: string;
}

/** A standing notice in the page (not a toast): a quiet surface with a hairline, an icon, the text
 *  and an optional action at the end. `negative` is an alert, the others a status. */
export function Banner({ tone = 'neutral', icon, action, children, className }: BannerProps) {
  const glyph = icon ?? (tone === 'negative' || tone === 'warning' ? 'alert' : tone === 'positive' ? 'check' : 'info');
  return (
    <div className={cx('ds-banner', `ds-banner--${tone}`, className)} role={tone === 'negative' ? 'alert' : 'status'}>
      {renderIcon(glyph, 'ds-banner__icon')}
      <div className="ds-banner__text">{children}</div>
      {action != null && <div className="ds-banner__action">{action}</div>}
    </div>
  );
}

export interface BadgeProps {
  /** The number; nothing renders at 0 or below, above 99 it shows "99+". */
  count: number;
  /** The badge's name for screen readers ("3 neue"). */
  label: string;
  /** accent (the brand fill) or neutral (grey); default the badge colour (red, as on iOS). */
  tone?: 'accent' | 'neutral';
}

/** A count or dot on an icon or beside a word (new, unread), with the words a screen reader says. */
export function Badge({ count, label, tone }: BadgeProps) {
  if (!(count > 0)) return null;
  return <span className={cx('ds-badge', tone && `ds-badge--${tone}`)} role="img" aria-label={label}>{count > 99 ? '99+' : count}</span>;
}

export interface StatusProps {
  /** The state's colour: accent, positive, negative, warning or neutral; default muted. */
  tone?: 'accent' | Tone;
  /** An icon before the words; default a dot. */
  icon?: IconLike;
  /** Tinted in the tone's colour, no frame (a detail's state in its head). */
  pill?: boolean;
  /** The state in words ("Bezahlt"). */
  children: ReactNode;
}

/** A state in its colour (dot or icon and words). `pill`: tinted in that colour, no frame (a
 *  detail's state in its head); never a frame, which reads as a button. */
export function Status({ tone, icon, pill, children }: StatusProps) {
  return <span className={cx('ds-status', pill && 'ds-status--pill')} data-tone={tone}>{renderIcon(icon)}{children}</span>;
}

export interface StampProps {
  /** The frame's and text's colour: accent, positive, negative, warning or neutral; default muted. */
  tone?: 'accent' | Tone;
  /** The mark's words ("Storniert"). */
  children: ReactNode;
}

/** A framed mark over or beside a document's title ("Storniert", "Bezahlt"). A row's state is a
 *  `Status`. */
export function Stamp({ tone, children }: StampProps) {
  return <span className="ds-stamp" data-tone={tone}>{children}</span>;
}

// ================================================================ Figures

export interface StatItem {
  label: ReactNode; value: ReactNode; tone?: Tone; delta?: ReactNode; deltaTone?: Tone;
  /** The figure opens its list (the whole figure is the link, 44 high at least). */
  href?: string; onClick?: () => void;
  /** A muted line under the label ("seit 1. Januar", "von 12"). */
  context?: ReactNode;
  /** An icon before the label (F139). */
  icon?: IconLike;
  /** A small chart at the figure's end beside the value (`Spark`, `Ticks`); decoration, the value
   *  says it in words. */
  aside?: ReactNode;
  /** One control for this figure at its end (a small Button: skip, stop); never inside the link. */
  action?: ReactNode;
  /** The figure takes twice the share of the band's width (a long value, a value with context). */
  wide?: boolean;
  /** No data yet: value and context are placeholders at their final size (the band keeps its
   *  height when the data comes). */
  loading?: boolean;
}

/**
 * Fits a band's values to their columns (F148): when a value is wider than its column, every value
 * of the band gets the same smaller size (`--ds-stat-scale`), down to `--ds-stat-fit-min` of the
 * natural size; a value still too wide there wraps (`data-fit-wrap`), never cut. Measured when the
 * band changes size (resize observer, after the browser's layout) and when its values change
 * (in the next frame before its paint), never in the middle of a commit.
 */
function useStatFit(band: RefObject<HTMLDListElement | null>, inline?: boolean) {
  useLayoutEffect(() => {
    const dl = band.current;
    if (!dl || inline || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    // A wrapped band stays wrapped until it is wider than when it wrapped (measured wrapped, its
    // values fit their columns: no flip-flop)
    let wrappedAt = 0;
    const setWrap = (wrap: boolean) => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => dl.toggleAttribute('data-fit-wrap', wrap)); };
    const fit = () => {
      if (dl.hasAttribute('data-fit-wrap')) {
        if (dl.clientWidth > wrappedAt) setWrap(false);
        return;
      }
      const nums = dl.querySelectorAll<HTMLElement>('.ds-stat__num');
      const scale = parseFloat(dl.style.getPropertyValue('--ds-stat-scale')) || 1;
      let ratio = Infinity;
      for (const num of nums) {
        const need = num.getBoundingClientRect().width;
        const room = num.parentElement?.clientWidth ?? 0;
        if (need > 0 && room > 0) ratio = Math.min(ratio, room / need);
      }
      if (ratio === Infinity) return;
      const floor = parseFloat(getComputedStyle(dl).getPropertyValue('--ds-stat-fit-min')) || 1;
      const want = scale * ratio;
      const next = Math.max(floor, Math.min(1, Math.floor(want * 100) / 100));
      if (Math.abs(next - scale) >= 0.01) {
        if (next < 1) dl.style.setProperty('--ds-stat-scale', String(next));
        else dl.style.removeProperty('--ds-stat-scale');
      }
      // Wrapping changes the band's height: in the next frame (in the observer's callback that
      // would resize the observed band again in the same frame, a loop error)
      if (want < floor) { wrappedAt = dl.clientWidth; setWrap(true); }
    };
    // The band's own size from the observer (only the band: a value's line keeps its height, so a
    // fit changes nothing the observer watches, no loop); new values from a mutation observer,
    // fitted in the coming frame's animation callbacks (before its paint, in its own layout)
    const observer = new ResizeObserver(fit);
    observer.observe(dl);
    let next = 0;
    const changed = new MutationObserver(() => { cancelAnimationFrame(next); next = requestAnimationFrame(fit); });
    changed.observe(dl, { childList: true, subtree: true, characterData: true });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(next); observer.disconnect(); changed.disconnect(); };
  }, [band, inline]);
}

export interface StatBandProps {
  /** The figures: label, value, and optional tone, delta, context, icon, aside, action, link. */
  items: StatItem[];
  /** The values in the large display size (34), for a page's key figures. */
  hero?: boolean;
  /** Value and label on one line (a compact band in a panel or a stage). */
  inline?: boolean;
  /** Every figure waits for the same data: placeholders at their final size. */
  loading?: boolean;
  className?: string;
  /** The app router's link component for figures with `href`; default a plain <a>. */
  link?: TabsLink;
}

/** Figures side by side, parted by hairlines; a figure that wraps to the next line starts without
 *  a line before it and on the same edge as the first. The columns do not follow the values (F155):
 *  two a row on a phone, from 744 as many as fit at --ds-stat-basis, so the band keeps its shape
 *  when the data come; a value wider than its column shrinks with the band's others (F148).
 *  `inline`: value and label on one line (a compact band in a panel or a stage). `loading`: every
 *  figure waits for the same data. */
export function StatBand({ items, hero, inline, loading, className, link }: StatBandProps) {
  const band = useRef<HTMLDListElement>(null);
  useStatFit(band, inline);
  return (
    <dl ref={band} className={cx('ds-stats', hero && 'ds-stats--hero', inline && 'ds-stats--inline', className)} aria-busy={loading || undefined}>
      {items.map((s, i) => {
        const wait = loading || s.loading;
        const label = s.icon != null ? <>{renderIcon(s.icon, 'ds-stat__icon')}{s.label}</> : s.label;
        return (
          <div key={i} className={cx('ds-stat', (s.href != null || s.onClick != null) && 'ds-stat--link', s.wide && 'ds-stat--wide')} data-side={s.aside != null || s.action != null ? '' : undefined}>
            <dt className="ds-stat__label">
              {s.href != null ? (link ? link({ href: s.href, className: 'ds-stat__hit', children: label, onClick: s.onClick }) : <a href={s.href} className="ds-stat__hit" onClick={s.onClick}>{label}</a>)
                : s.onClick != null ? <button type="button" className="ds-stat__hit" onClick={s.onClick}>{label}</button> : label}
            </dt>
            <dd className="ds-stat__value" data-tone={wait ? undefined : s.tone}><span className="ds-stat__num">{wait ? <span className="ds-skel ds-skel--stat" aria-hidden="true" /> : s.value}</span></dd>
            {s.delta != null && !wait && <dd className={cx('ds-stat__delta', s.deltaTone && `ds-tone-${s.deltaTone}`)}>{s.delta}</dd>}
            {s.context != null && <dd className="ds-stat__context">{wait ? <span className="ds-skel ds-skel--text" aria-hidden="true" /> : s.context}</dd>}
            {/* Loading, the chart's column keeps its width (the label does not wrap anew, F155) */}
            {s.aside != null && <dd className="ds-stat__aside" aria-hidden="true">{wait ? <span className="ds-skel ds-skel--aside" /> : s.aside}</dd>}
            {s.action != null && <dd className="ds-stat__action">{s.action}</dd>}
          </div>
        );
      })}
    </dl>
  );
}

export interface TicksProps {
  /** One bar per value, scaled to the largest; 0 or less is a zero mark. */
  values: number[];
  /** The bars' colour (warning, negative, positive); default the chart series colour. */
  tone?: Tone;
  /** 30 high instead of 18. */
  tall?: boolean;
  /** The index of the bar the value reads out (marked, the others muted); null or absent: none. */
  picked?: number | null;
  className?: string;
}

/** Tiny bars for a figure's `aside` (runs per day, jobs per hour): one bar per value, the last one
 *  full colour; `picked` marks the one the value reads out. Decoration: the value says it. */
export function Ticks({ values, tone, tall, picked, className }: TicksProps) {
  const max = Math.max(1, ...values);
  return (
    <span className={cx('ds-ticks', tall && 'ds-ticks--tall', className)} data-tone={tone} data-picking={picked != null ? '' : undefined} aria-hidden="true">
      {values.map((v, i) => {
        const style: Vars = { '--ds-tick': Math.max(0, v) / max };
        return <i key={i} style={style} data-zero={v <= 0 ? '' : undefined} data-picked={i === picked ? '' : undefined} />;
      })}
    </span>
  );
}

/** A data series' colour: a slot of the chart palette (1 to 8) or a tone. */
export type SeriesColor = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | Tone;

/** The token of a series colour, for a chart mark or its legend: `var(--ds-color-data-3)`. A tone
 *  takes the palette's own positive, negative and grey; a warning the status colour. */
export function seriesColor(color: SeriesColor): string {
  const token = color === 'warning' ? '--ds-color-warning' : `--ds-color-data-${color === 'neutral' ? 'muted' : color}`;
  return `var(${token})`;
}

export interface SparkProps {
  /** The course, oldest first; fewer than two values render nothing. null is a gap in the line. */
  values: Array<number | null>;
  /** Fills the area under the line. */
  area?: boolean;
  /** Takes 0 into the scale and draws a dashed zero line when the values cross it. */
  zero?: boolean;
  /** A dot on the last value (default true). */
  dot?: boolean;
  /** The line's colour: a data slot (1 to 8) or a tone; default the brand's series colour. */
  color?: SeriesColor;
  /** Makes the line an image with this name; without it decorative (the value says it). */
  label?: string;
  className?: string;
}

/** A small course line (and area) without axes; charts with axes stay the app's. The line is
 *  drawn in a stretched 100 × 100 box; the end dot is an element, so it stays round. */
export function Spark({ values, area = false, zero = false, dot = true, color, label, className }: SparkProps) {
  const known = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (values.length < 2 || !known.length) return null;
  const min = Math.min(...known, zero ? 0 : Infinity);
  const max = Math.max(...known, zero ? 0 : -Infinity);
  const span = max - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 100 - ((v - min) / span) * 100;
  // One stretch of line per run between gaps; a value alone between two gaps is a point (round cap)
  let line = '', fill = '', run = '', from = 0;
  values.forEach((v, i) => {
    const gap = v == null || !Number.isFinite(v);
    if (!gap) {
      if (!run) from = i;
      run += `${run ? 'L' : 'M'}${x(i).toFixed(2)},${y(v).toFixed(2)}`;
    }
    if (run && (gap || i === values.length - 1)) {
      const to = gap ? i - 1 : i;
      line += to === from ? `${run}h0` : run;
      if (to > from) fill += `${run}L${+x(to).toFixed(2)},100L${+x(from).toFixed(2)},100Z`;
      run = '';
    }
  });
  const last = values[values.length - 1];
  // left comes from the CSS: the line ends --ds-spark-end inside, the dot sits on that end
  const end: Vars = { top: `${y(last ?? 0)}%` };
  const style: Vars | undefined = color ? { color: seriesColor(color) } : undefined;
  return (
    <span className={cx('ds-spark', className)} data-colored={color ? '' : undefined} style={style} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {area && <path className="ds-spark__area" d={fill} />}
        {zero && min < 0 && max > 0 && <line className="ds-spark__zero" x1="0" x2="100" y1={y(0)} y2={y(0)} />}
        <path className="ds-spark__line" d={line} />
      </svg>
      {dot && last != null && Number.isFinite(last) && <span className="ds-spark__dot" style={end} />}
    </span>
  );
}

export interface ProgressProps {
  /** How far, from 0 to `max`; the bar clamps outside that range. */
  value: number;
  /** The full value (default 1: `value` is a fraction). */
  max?: number;
  /** The bar's colour (warning, negative, positive); default the indicator colour. */
  tone?: Tone;
  /** 2 high instead of 6. */
  thin?: boolean;
  /** The progress bar's name for screen readers ("Budget Lebensmittel"). */
  label: string;
  /** A visible line above the bar ("CHF 320 von 500"). */
  text?: ReactNode;
  className?: string;
}

/** A bar that fills up to a share of a whole (a budget, an import), with its name and an optional
 *  line above. */
export function Progress({ value, max = 1, tone, thin, label, text, className }: ProgressProps) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const style: Vars = { '--ds-progress': ratio };
  return (
    <div className={className}>
      {text != null && <div className="ds-progress__label">{text}</div>}
      <span className={cx('ds-progress', thin && 'ds-progress--thin')} data-tone={tone} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} style={style}>
        <span />
      </span>
    </div>
  );
}

// ================================================================ Key-value

export interface KeyValueItem {
  label: ReactNode;
  value: ReactNode;
  /** Long values: label above, value below, left aligned. */
  stack?: boolean;
  /** A pen instead of a chevron: the row edits the value. */
  edit?: boolean;
  onClick?: () => void;
  href?: string;
}

export interface KeyValueProps {
  /** The rows: label, value, and optionally stack, edit, onClick or href. */
  items: KeyValueItem[];
  /** Names the block as a group for screen readers. */
  label?: string;
  /** Rows 44 high with 14 text, for a panel or a narrow column. */
  dense?: boolean;
  className?: string;
}

/** `dense`: rows 44 high (the target) with a 14 label, for facts in a panel or a narrow column. */
export function KeyValue({ items, label, dense, className }: KeyValueProps) {
  return (
    <div className={cx('ds-kv', dense && 'ds-kv--dense', className)} role={label ? 'group' : undefined} aria-label={label}>
      {items.map((it, i) => {
        const cls = cx('ds-kv__row', it.stack && 'ds-kv__row--stack');
        const inner = (
          <>
            <span className="ds-kv__label">{it.label}</span>
            <span className="ds-kv__value">{it.value}</span>
            {(it.onClick || it.href) && <Icon name={it.edit ? 'pencil' : 'chevR'} className="ds-kv__edit" />}
          </>
        );
        if (it.href) return <a key={i} className={cls} href={it.href}>{inner}</a>;
        if (it.onClick) return <button key={i} type="button" className={cls} onClick={it.onClick}>{inner}</button>;
        return <div key={i} className={cls}>{inner}</div>;
      })}
    </div>
  );
}

// ================================================================ Empty, loading

export interface EmptyStateProps {
  /** The large muted icon on top (default inbox). */
  icon?: IconLike;
  /** A short bold line above the text ("Noch keine Belege"). */
  title?: ReactNode;
  /** What is missing and how it comes, a sentence. */
  text: ReactNode;
  /** One button under the text (the way out: add, import). */
  action?: ReactNode;
}

/** Fills a list or page that has nothing to show: what is missing, how it comes and one next
 *  step. */
export function EmptyState({ icon = 'inbox', title, text, action }: EmptyStateProps) {
  return (
    <div className="ds-empty">
      {renderIcon(icon)}
      {title != null && <p className="ds-empty__title">{title}</p>}
      <p className="ds-empty__text">{text}</p>
      {action}
    </div>
  );
}

export interface SkeletonProps {
  /** The shape: text (a 14 line, default), hero (a 34 key figure), chip (an icon chip), block (a 16 line at full width). */
  variant?: 'text' | 'hero' | 'chip' | 'block';
  /** The width as a CSS length ("62%", "8rem"); default 60 % for text, 50 % for hero. */
  width?: string;
}

/** Grey shapes while nothing is there yet. Where an old picture exists, keep it instead. */
export function Skeleton({ variant = 'text', width }: SkeletonProps) {
  const style: Vars | undefined = width ? { '--ds-skel-w': width } : undefined;
  return <span className={cx('ds-skel', variant !== 'block' && `ds-skel--${variant}`)} style={style} aria-hidden="true" />;
}

export interface SkeletonGroupProps {
  /** How many placeholder rows (default 3). */
  rows?: number;
  /** Announced while loading ("Buchungen werden geladen"). */
  label: string;
}

/** A group of skeleton rows (lead chip, two lines). `label` is announced ("Loading bookings"). */
export function SkeletonGroup({ rows = 3, label }: SkeletonGroupProps) {
  return (
    <div className="ds-group" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="ds-skel-row">
          <Skeleton variant="chip" />
          <div><Skeleton width="62%" /><Skeleton width="38%" /></div>
        </div>
      ))}
    </div>
  );
}

// ================================================================ Popover and context menu

/**
 * A finger that taps beside an open menu only closes it: the click that follows is swallowed, so
 * the row under the finger does not open too. A mouse keeps the desktop's way (one click does both).
 */
function useTapAway(open: boolean, pop: RefObject<HTMLElement | null>, anchor: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const at = e.target as Node | null;
      if (e.pointerType === 'mouse' || pop.current?.contains(at) || anchor.current?.contains(at)) return;
      const end = () => {
        window.clearTimeout(timer);
        document.removeEventListener('click', swallow, true);
        document.removeEventListener('pointerdown', end, true);
      };
      const swallow = (c: MouseEvent) => { c.preventDefault(); c.stopPropagation(); end(); };
      // No click follows a scroll or a long press
      const timer = window.setTimeout(end, TAP_AWAY_MS);
      document.addEventListener('click', swallow, true);
      queueMicrotask(() => document.addEventListener('pointerdown', end, true));
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [open, pop, anchor]);
}
const TAP_AWAY_MS = 700;

function usePlacement(open: boolean, anchor: RefObject<HTMLElement | null>, pop: RefObject<HTMLElement | null>, align: 'start' | 'end', point?: { x: number; y: number } | null) {
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const p = pop.current;
      const a = anchor.current;
      if (!p) return;
      const r = point ? { top: point.y, left: point.x, width: 0, height: 0 } : a?.getBoundingClientRect();
      if (!r) return;
      const margin = resolveLength('--ds-page-margin') || 0;
      const gap = resolveLength('--ds-space-8') || 0;
      const at = placeAt(
        { top: r.top, left: r.left, width: r.width, height: r.height },
        { width: p.offsetWidth, height: p.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        { margin, gap, align },
      );
      p.style.top = `${at.top}px`;
      p.style.left = `${at.left}px`;
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchor, pop, align, point]);
}

export interface InfoTipProps {
  /** The info button's name ("Was heisst das?"). */
  label: string;
  /** A bold first line in the popover. */
  title?: ReactNode;
  /** The explanation shown in the popover. */
  children: ReactNode;
}

/** An explanation behind an info button (instead of a sentence on the page). */
export function InfoTip({ label, title, children }: InfoTipProps) {
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  useEffect(() => {
    const p = pop.current;
    if (!p) return;
    const toggle = (e: Event) => setOpen((e as ToggleEvent).newState === 'open');
    p.addEventListener('toggle', toggle);
    return () => p.removeEventListener('toggle', toggle);
  }, []);
  usePlacement(open, btn, pop, 'start');
  useTapAway(open, pop, btn);
  // The button is the popover's invoker (popoverTarget), not a click handler: a second tap closes.
  // With onClick + togglePopover the light dismiss closed it on press and the click opened it again.
  return (
    <>
      <button ref={btn} type="button" className="ds-infotip" aria-label={label} aria-expanded={open} aria-controls={id} popoverTarget={id}>
        <Icon name="info" />
      </button>
      <div ref={pop} id={id} className="ds-popover" popover="auto" role="note">
        {title != null && <strong className="ds-popover__title">{title}</strong>}
        {children}
      </div>
    </>
  );
}

export interface MenuItem {
  label: string;
  icon?: IconLike;
  /** negative for a destructive entry (red, at the end). */
  tone?: 'negative';
  disabled?: boolean;
  /** A choice in the menu (sort by, show as): a check before the chosen entry, read out as a
   *  menuitemradio. Leave undefined for a plain action. */
  checked?: boolean;
  onSelect: () => void;
}

/** A group of entries with an optional title (a short muted line over it: "Sortieren nach"). */
export interface MenuSection { title?: string; items: MenuItem[] }

export interface ContextMenuProps {
  /** The menu button's accessible name ("More actions for …"). */
  label: string;
  /** Groups of entries, separated by a line (or `sections` with titles). */
  groups?: MenuItem[][];
  /** Groups with a title each; replaces `groups`. */
  sections?: MenuSection[];
  /** Also open on long press, right click and Shift+F10 / the menu key on this element. */
  target?: RefObject<HTMLElement | null>;
  /** The button's content (default: the ellipsis icon). */
  trigger?: ReactNode;
  className?: string;
}

/**
 * A menu at a ⋯ button (and optionally on long press of a row): entries 44 high, groups with a
 * line, a destructive entry in red; arrows, Home, End, Escape; focus returns to the button.
 */
export function ContextMenu({ label, groups = [], sections, target, trigger, className }: ContextMenuProps) {
  const parts: MenuSection[] = sections ?? groups.map((items) => ({ items }));
  const ITEM = '[role="menuitem"], [role="menuitemradio"]';
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const id = useId();
  const show = useCallback((at: { x: number; y: number } | null) => {
    setPoint(at);
    pop.current?.showPopover();
  }, []);
  useEffect(() => {
    const p = pop.current;
    if (!p) return;
    const toggle = (e: Event) => {
      const now = (e as ToggleEvent).newState === 'open';
      setOpen(now);
      if (now) requestAnimationFrame(() => p.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"]), [role="menuitemradio"]:not([aria-disabled="true"])')?.focus());
    };
    p.addEventListener('toggle', toggle);
    return () => p.removeEventListener('toggle', toggle);
  }, []);
  useEffect(() => {
    const el = target?.current;
    if (!el) return;
    let timer = 0;
    const context = (e: MouseEvent) => { e.preventDefault(); show({ x: e.clientX, y: e.clientY }); };
    const key = (e: KeyboardEvent) => { if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') { e.preventDefault(); show(null); } };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      const at = { x: e.clientX, y: e.clientY };
      timer = window.setTimeout(() => show(at), LONG_PRESS_MS);
    };
    const cancel = () => window.clearTimeout(timer);
    el.addEventListener('contextmenu', context);
    el.addEventListener('keydown', key);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', cancel);
    el.addEventListener('pointermove', cancel);
    el.addEventListener('pointercancel', cancel);
    return () => {
      cancel();
      el.removeEventListener('contextmenu', context);
      el.removeEventListener('keydown', key);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', cancel);
      el.removeEventListener('pointermove', cancel);
      el.removeEventListener('pointercancel', cancel);
    };
  }, [target, show]);
  usePlacement(open, btn, pop, 'end', point);
  useTapAway(open, pop, btn);
  const close = () => {
    pop.current?.hidePopover();
    btn.current?.focus();
  };
  const onKey = (e: ReactKeyboardEvent) => {
    const items = [...(pop.current?.querySelectorAll<HTMLElement>(ITEM.split(', ').map((r) => `${r}:not([aria-disabled="true"])`).join(', ')) ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') { close(); return; }
    if (next == null || items.length === 0) return;
    e.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  };
  return (
    <>
      <button ref={btn} type="button" className={cx('ds-headbtn', className)} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => (open ? close() : show(null))}>
        {trigger ?? <Icon name="ellipsis" />}
      </button>
      <div ref={pop} id={id} className="ds-menu" popover="auto" role="menu" aria-label={label} onKeyDown={onKey}>
        {parts.map((g, gi) => (
          <div key={gi} className="ds-menu__group" role="group" aria-label={g.title}>
            {g.title != null && <div className="ds-menu__title" aria-hidden="true">{g.title}</div>}
            {g.items.map((it) => (
              <button key={it.label} type="button" role={it.checked != null ? 'menuitemradio' : 'menuitem'} aria-checked={it.checked} className={cx('ds-menu__item', it.checked != null && 'ds-menu__item--pick')} data-tone={it.tone} aria-disabled={it.disabled || undefined} tabIndex={-1} onClick={() => { close(); it.onSelect(); }}>
                {it.checked != null && <Icon name="check" className="ds-menu__check" />}
                <span>{it.label}</span>
                {renderIcon(it.icon)}
              </button>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

// ================================================================ Stage and inspector

export interface StageProps {
  /** The view (picture, canvas, map) and its floating controls and inspector. */
  children: ReactNode;
  /** Makes the stage a named region for screen readers ("Grundriss"). */
  label?: string;
  className?: string;
}

/**
 * A stage: a photo, a canvas, a map or a 3D view that fills its box, with controls floating on it
 * (Segment floating, SwitchButton floating, `.ds-float`) and an Inspector. Positions its children.
 */
export function Stage({ children, label, className }: StageProps) {
  return <div className={cx('ds-stage', className)} role={label ? 'region' : undefined} aria-label={label}>{children}</div>;
}

export interface StageControlsProps {
  /** The floating controls (Segment floating, SwitchButton floating, IconButton filled). */
  children: ReactNode;
  /** Where they sit on the stage: top (default), bottom, top-end or bottom-end. */
  place?: 'top' | 'bottom' | 'top-end' | 'bottom-end';
  className?: string;
}

/** Controls floating on a stage, at a corner or an edge; they wrap and never cover each other. */
export function StageControls({ children, place = 'top', className }: StageControlsProps) {
  return <div className={cx('ds-stage__controls', `ds-stage__controls--${place}`, className)}>{children}</div>;
}

/** The page's room under an open window inspector on <html> (written only when it changes: a value
 *  on <html> restyles the document). */
function writeInspectorBlock(px: number): void {
  const root = document.documentElement;
  const v = `${Math.round(px)}px`;
  if (root.style.getPropertyValue('--ds-inspector-block') !== v) root.style.setProperty('--ds-inspector-block', v);
}

export interface InspectorProps {
  /** Shows the details of what is chosen; the app owns the state. */
  open: boolean;
  /** Called on × or Escape; drop the selection there. */
  onClose: () => void;
  /** The chosen object's name, the panel's heading. */
  title: ReactNode;
  /** A muted line under the title. */
  subtitle?: ReactNode;
  /** A mark before the title (an icon chip, a symbol). */
  lead?: ReactNode;
  /** The close button's name ("Schliessen"). */
  closeLabel: string;
  /** The details. */
  children: ReactNode;
  /** One panel fixed at the window's edge for several stages of a page, instead of inside one stage. */
  window?: boolean;
  className?: string;
  /** Shown while nothing is chosen (`open` false): a title (optional), its name for assistive
   *  technology when there is no title, and the content. */
  rest?: { title?: ReactNode; label?: string; children: ReactNode };
  /** Two heights below 900; the labels of the grab button (to the large and back). */
  stops?: { grow: string; shrink: string };
  /** A window panel below 900 as high as its content instead of its stop's height (F166): only
   *  for details that are short and complete at the first paint; one that grows later moves the
   *  stage above it. */
  fit?: boolean;
}

/**
 * The details of what is chosen on a stage, beside it, not modal: no scrim, no focus trap, the
 * stage stays usable. On a phone it lies at the bottom (at most half the height, a grab line);
 * from 900 on it floats as a card at the stage's right, --ds-inspector-width wide. Escape inside
 * closes it. `lead`: a mark before the title (an icon chip, a symbol). Closing, the last content
 * fades out (--ds-duration-effects) instead of vanishing. `window` (F132, F152): one panel for
 * several stages of a page, fixed at the window's edge: on a phone above the tab bar and the footer
 * in its stop's height from the first frame (F166; `fit`: as high as its content), the page's
 * scroller ends above it (the stage shrinks with it, its controls stay clear); from 900 at the
 * bottom right, as high as its content and at most half the window (F160; the stage's bars and
 * chips at the top stay free, a long detail scrolls inside).
 * While it is shown `<html data-ds-inspector>` and the stage controls keep clear of it
 * (--ds-inspector-room). `rest` (F153): what the panel shows while nothing is chosen (figures, a
 * hint); the panel then stays and `open` swaps in the details. `stops` (F153, below 900): two
 * heights, the medium (half) and the large one; the grab line becomes a button that switches them.
 * Closing with the focus inside, the focus goes back to what had it before (the chosen object).
 */
export function Inspector({ open, onClose, title, subtitle, lead, closeLabel, children, window: fixed, rest, stops, fit, className }: InspectorProps) {
  const titleId = useId();
  // The last open content stays while it fades out (the app usually drops the selection at once)
  const last = useRef({ title, subtitle, lead, children });
  if (open) last.current = { title, subtitle, lead, children };
  const [leaving, setLeaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setLeaving(!open && rest == null);
  }
  const [large, setLarge] = useState(false);
  const panel = useRef<HTMLElement>(null);
  // Focus back on close: the panel turns inert, and a focus inside it (its × or a field) would fall
  // to the page's start. It goes to what had it before the panel (the chosen object on the stage).
  const opener = useRef<HTMLElement | null>(null);
  const focusIn = useRef(false);
  useLayoutEffect(() => {
    if (open) {
      const a = document.activeElement as HTMLElement | null;
      if (a && a !== document.body && !panel.current?.contains(a)) opener.current = a;
      return;
    }
    const a = document.activeElement;
    if ((focusIn.current || a == null || a === document.body) && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    focusIn.current = false;
  }, [open]);
  // Before the paint: without a fade (reduced motion) the panel goes in the same frame
  useLayoutEffect(() => {
    if (!leaving) return;
    const el = panel.current;
    const runs = el && typeof el.getAnimations === 'function' ? el.getAnimations().filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))) : [];
    if (!runs.length) { setLeaving(false); return; }
    let live = true;
    void Promise.allSettled(runs.map((a) => a.finished)).then(() => { if (live) setLeaving(false); });
    return () => { live = false; };
  }, [leaving]);
  const resting = !open && !leaving && rest != null;
  const shown = open || leaving || resting;
  const present = fixed && (open || rest != null);
  // A window panel: <html data-ds-inspector> while it is there, and its height (on a phone the
  // page's scroller ends above it); written only when it changes, then from the observer
  useLayoutEffect(() => {
    if (!present) return;
    const root = document.documentElement;
    root.setAttribute('data-ds-inspector', '');
    const el = panel.current;
    const observer = el && typeof ResizeObserver !== 'undefined' ? new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.borderBoxSize?.[0];
      writeInspectorBlock(box ? box.blockSize : el.offsetHeight);
    }) : null;
    if (el) observer?.observe(el);
    return () => { observer?.disconnect(); root.removeAttribute('data-ds-inspector'); root.style.removeProperty('--ds-inspector-block'); };
  }, [present]);
  // Below 900 the page's room in the commit that shows the panel or changes its height (a stop,
  // details or rest), read once: the observer reports it only after the frame's own layout, and a
  // stage that measures itself in that frame (or paints it) saw the full height and jumped (F166)
  const narrow = present && typeof matchMedia === 'function' && matchMedia(`(width < ${BREAKPOINTS.desk}px)`).matches;
  useLayoutEffect(() => {
    if (narrow && panel.current) writeInspectorBlock(panel.current.offsetHeight);
  }, [narrow, open, resting, large, fit]);
  if (!shown) return null;
  const view = open || leaving ? (open ? { title, subtitle, lead, children } : last.current) : null;
  const headTitle = view ? view.title : rest?.title;
  return (
    <aside ref={panel} className={cx('ds-inspector', fixed && 'ds-inspector--window', className)} aria-labelledby={headTitle != null ? titleId : undefined} aria-label={headTitle == null ? rest?.label : undefined}
      data-leaving={open || resting ? undefined : ''} data-rest={resting ? '' : undefined} data-stop={stops && large ? 'large' : undefined} data-fit={fixed && fit ? '' : undefined} inert={open || resting ? undefined : true} aria-hidden={open || resting ? undefined : true}
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); onClose(); } }}
      onFocus={(e) => {
        focusIn.current = true;
        const from = e.relatedTarget as HTMLElement | null;
        if (from && !e.currentTarget.contains(from)) opener.current = from;
      }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) focusIn.current = false; }}>
      {stops
        ? <button type="button" className="ds-inspector__grab ds-inspector__grab--button" aria-label={large ? stops.shrink : stops.grow} aria-expanded={large} onClick={() => setLarge((l) => !l)}><span aria-hidden="true" /></button>
        : <div className="ds-inspector__grab" aria-hidden="true" />}
      {headTitle != null && (
        <div className="ds-inspector__head">
          {view?.lead != null && <span className="ds-inspector__lead">{view.lead}</span>}
          <div className="ds-inspector__titles">
            <h2 id={titleId} className="ds-inspector__title">{headTitle}</h2>
            {view?.subtitle != null && <p className="ds-inspector__sub">{view.subtitle}</p>}
          </div>
          {view != null && <CloseButton label={closeLabel} onClick={onClose} />}
        </div>
      )}
      <div className="ds-inspector__body">{view ? view.children : rest?.children}</div>
    </aside>
  );
}

// ================================================================ Sheet and list sheet

export interface SheetProps {
  /** Shown or not; the app owns the state. */
  open: boolean;
  /** Called on ×, Escape, a tap on the scrim or a drag down; set `open` to false there. */
  onClose: () => void;
  /** The sheet's title in its head (its accessible name). */
  title: ReactNode;
  /** The word of the × in the head ("Schliessen"). */
  closeLabel: string;
  /** Opens in the large stop (92 % of the screen). */
  tall?: boolean;
  /** The body; it scrolls inside the sheet. */
  children: ReactNode;
  /** Fixed buttons under the scrolling body, on the sheet's own surface. On a phone one main
   *  action, full width (`<Button variant="primary" block>`); the × in the head is the way out, so
   *  no second "Cancel" button. Several buttons: a `ButtonRow` (right-aligned by content from 744). */
  foot?: ReactNode;
  /** A mark before the title (an IconChip, a logo). */
  lead?: ReactNode;
  /** One line under the title. */
  subtitle?: ReactNode;
  /** Keep the body and foot rendered while closed (a form that keeps its input between openings).
   *  By default they render only while the sheet is open (and until its <dialog> has closed). */
  keepMounted?: boolean;
  /** The <dialog>'s id (tests, aria-controls). */
  id?: string;
  /** The title's id (the sheet's content may name itself by it: a list box, a form). */
  titleId?: string;
  /** Where the focus goes on close (default: what had it when the sheet opened). A field whose
   *  button opens the sheet passes the button: pressed by a finger it never took the focus. */
  returnFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

/** The sheet on the sheet module's <dialog> (focus, scroll lock, Escape, drag to close); opaque,
 *  glass with data-ds-sheet="glass". */
export function Sheet({ open, onClose, title, closeLabel, tall, children, foot, lead, subtitle, keepMounted, id, titleId: titleIdProp, returnFocus, className }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // The content lives while the sheet is open and until the <dialog> has closed
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useEffect(() => {
    const dialog = ref.current;
    if (open || !dialog) return undefined;
    if (!dialog.open) { setShown(false); return undefined; }
    const closed = () => setShown(false);
    dialog.addEventListener('close', closed, { once: true });
    return () => dialog.removeEventListener('close', closed);
  }, [open]);
  const live = keepMounted || open || shown;
  const body = useRef<HTMLDivElement>(null);
  const ownTitleId = useId();
  const titleId = titleIdProp ?? ownTitleId;
  // A line under the head and over the foot only while the body scrolls under them; written to the
  // dialog, so scrolling never re-renders
  useEffect(() => {
    const dialog = ref.current;
    const el = body.current;
    if (!open || !dialog || !el) return undefined;
    let frame = 0;
    const mark = () => {
      frame = 0;
      dialog.toggleAttribute('data-more-start', el.scrollTop > 2);
      dialog.toggleAttribute('data-more-end', el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(mark); };
    mark();
    el.addEventListener('scroll', later, { passive: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later);
    resize?.observe(el);
    if (el.firstElementChild) resize?.observe(el.firstElementChild);
    return () => { cancelAnimationFrame(frame); el.removeEventListener('scroll', later); resize?.disconnect(); };
  }, [open]);
  // Drag to close where the sheet sits at the bottom (below the tablet breakpoint; above it the
  // sheet is a centred dialog).
  const [below] = useState(() => (typeof document === 'undefined' ? undefined : resolveLength('--ds-bp-tablet') || BREAKPOINTS.tablet));
  useSheet(ref, open, onClose, { returnFocus: returnFocus?.current ?? null });
  useSheetDrag(ref, { onClose, below });
  return (
    <dialog ref={ref} id={id} className={cx('ds-sheet', tall && 'ds-sheet--tall', className)} data-sheet="" aria-labelledby={titleId}>
      <div className="ds-sheet__grab" data-sheet-handle="" aria-hidden="true"><span /></div>
      <header className="ds-sheet__head" data-sheet-handle="">
        {lead != null && <span className="ds-sheet__lead">{lead}</span>}
        {subtitle != null ? (
          <div className="ds-sheet__titles"><h2 id={titleId} tabIndex={-1}>{title}</h2><p className="ds-sheet__sub">{subtitle}</p></div>
        ) : <h2 id={titleId} tabIndex={-1}>{title}</h2>}
        <CloseButton label={closeLabel} onClick={onClose} className="ds-sheet__close" />
      </header>
      <div ref={body} className="ds-sheet__body">{live ? children : null}</div>
      {foot != null && live && <div className="ds-sheet__foot">{foot}</div>}
    </dialog>
  );
}

/** `hint`: a muted line under the label (what the option does), `count` a number at the end. */
export interface ListOption<T extends string = string> { value: T; label: ReactNode; count?: ReactNode; hint?: ReactNode }

export interface ListSheetProps<T extends string = string> {
  /** Shown or not; the app owns the state. */
  open: boolean;
  /** Called on ×, Escape, the scrim, a pick (single) or the done button; set `open` to false there. */
  onClose: () => void;
  /** The sheet's title (also the list's name). */
  title: ReactNode;
  /** The close button's name ("Schliessen"). */
  closeLabel: string;
  /** The choices: value, label, and an optional muted count and hint line. */
  options: ListOption<T>[];
  /** The chosen value; with `multiple` the chosen values. */
  value: T | T[];
  /** Called with the picked value, or with `multiple` the new list of values. */
  onChange: (value: T | T[]) => void;
  /** Several values can be chosen; a pick toggles and the sheet stays open. */
  multiple?: boolean;
  /** With `multiple`: the word of the done button in the foot ("Fertig"); without it no foot. */
  doneLabel?: string;
}

/** A choice as a sheet: one (closes on pick) or many (a done button in the foot). */
export function ListSheet<T extends string = string>({ open, onClose, title, closeLabel, options, value, onChange, multiple, doneLabel }: ListSheetProps<T>) {
  const titleId = useId();
  const selected = new Set<T>(Array.isArray(value) ? value : [value]);
  const pick = (v: T) => {
    if (!multiple) { onChange(v); onClose(); return; }
    const next = new Set(selected);
    if (next.has(v)) next.delete(v); else next.add(v);
    onChange([...next]);
  };
  return (
    <Sheet open={open} onClose={onClose} title={title} titleId={titleId} closeLabel={closeLabel} foot={multiple && doneLabel ? <Button variant="primary" block onClick={onClose}>{doneLabel}</Button> : undefined}>
      <div className="ds-group" role="listbox" aria-labelledby={titleId} aria-multiselectable={multiple || undefined}>
        {options.map((o) => (
          <button key={o.value} type="button" role="option" className="ds-option" aria-selected={selected.has(o.value)} onClick={() => pick(o.value)}>
            {o.hint != null ? <span className="ds-option__text"><span className="ds-option__label">{o.label}</span><span className="ds-option__hint">{o.hint}</span></span> : <span className="ds-option__label">{o.label}</span>}
            {o.count != null && <span className="ds-option__count">{o.count}</span>}
            <Icon name="check" className="ds-option__check" />
          </button>
        ))}
      </div>
    </Sheet>
  );
}

// ================================================================ Form controls (Paket B)
//
// Behaviour from React Aria Components (RAC: keyboard, segments, calendar grid, list box, screen
// reader texts, built-in date checks), the look from the module's tokens (components.css). Apps
// import them from here, never RAC directly. Every field takes `error` (from the app or a `Form`
// by its `name`), carries data-keyboard-reveal, and a text that is no value keeps what was typed,
// shows why and blocks the form's submit (setCustomValidity).

/** The controls' own words: errors of a typed amount or date, the sign and currency buttons, the
 *  calendar's quick picks, the search of a ComboField. German by default (RAC's built-in texts
 *  follow the locale too); an app in another language or with other words passes its own with
 *  `FormTextProvider`, or a part of them per field (`text`). */
export interface FormText {
  /** The text is no amount or number. */
  notANumber: string;
  /** More fraction digits than allowed (never rounded). */
  tooManyDecimals: (max: number) => string;
  /** "1.234" where at most two decimals are allowed: 1’234 meant? */
  ambiguous: (whole: string) => string;
  /** The sign button of a signed AmountField: an expense (negative) or an income. */
  negative: string;
  positive: string;
  /** The sign button's action ("zu Einnahme wechseln"). */
  switchTo: (other: string) => string;
  /** The currency button ("Währung CHF, wechseln"). */
  currency: (code: string) => string;
  close: string;
  calendar: string;
  quickPicks: string;
  today: string;
  yesterday: string;
  tomorrow: string;
  monthStart: string;
  monthEnd: string;
  thisMonth: string;
  lastMonth: string;
  thisYear: string;
  rangeHint: string;
  /** The two ends of a DateRangePicker, read with its label ("Zeitraum Anfang"). */
  rangeStart: string;
  rangeEnd: string;
  /** A typed date before `min`, after `max`, end before start. */
  dateMin: (date: string) => string;
  dateMax: (date: string) => string;
  dateOrder: string;
  dateUnavailable: string;
  search: (label: string) => string;
  searchPlaceholder: string;
  clearSearch: string;
  noMatch: (query: string) => string;
}

export const FORM_TEXT_DE: FormText = {
  notANumber: 'Das ist kein Betrag. Beispiel: 1’234.50',
  tooManyDecimals: (max) => (max === 0 ? 'Bitte ohne Nachkommastellen.' : max === 1 ? 'Höchstens eine Nachkommastelle.' : max === 2 ? 'Höchstens zwei Nachkommastellen.' : `Höchstens ${max} Nachkommastellen.`),
  ambiguous: (whole) => `Meinst du ${whole}? Dann ohne Punkt schreiben, sonst mit zwei Nachkommastellen.`,
  negative: 'Ausgabe',
  positive: 'Einnahme',
  switchTo: (other) => `zu ${other} wechseln`,
  currency: (code) => `Währung ${code}, wechseln`,
  close: 'Schliessen',
  calendar: 'Kalender öffnen',
  quickPicks: 'Schnellwahl',
  today: 'Heute',
  yesterday: 'Gestern',
  tomorrow: 'Morgen',
  monthStart: 'Monatsanfang',
  monthEnd: 'Monatsende',
  thisMonth: 'Dieser Monat',
  lastMonth: 'Letzter Monat',
  thisYear: 'Dieses Jahr',
  rangeHint: 'Erst den Anfang, dann das Ende tippen',
  rangeStart: 'Anfang',
  rangeEnd: 'Ende',
  dateMin: (date) => `Frühestens am ${date}.`,
  dateMax: (date) => `Spätestens am ${date}.`,
  dateOrder: 'Das Ende liegt vor dem Anfang.',
  dateUnavailable: 'Dieses Datum ist nicht möglich.',
  search: (label) => `${label} suchen`,
  searchPlaceholder: 'Suchen',
  clearSearch: 'Suche leeren',
  noMatch: (query) => (query ? `Nichts gefunden für «${query}»` : 'Nichts gefunden'),
};

const FormTextContext = createContext<FormText>(FORM_TEXT_DE);

export interface FormTextProviderProps {
  /** The words to replace, merged over the outer provider's (or the German default). */
  text: Partial<FormText>;
  /** The part of the app whose controls use these words. */
  children: ReactNode;
}

/** Words for every control inside (merged over the German default). */
export function FormTextProvider({ text, children }: FormTextProviderProps) {
  const parent = useContext(FormTextContext);
  return <FormTextContext.Provider value={{ ...parent, ...text }}>{children}</FormTextContext.Provider>;
}

/** The controls' words: the FormTextProvider's, a field's own `text` over them. */
export function useFormText(own?: Partial<FormText>): FormText {
  const ctx = useContext(FormTextContext);
  return own ? { ...ctx, ...own } : ctx;
}

/** Errors of a form by field name (Form's `validate`, `errors`); a field with that `name` shows its
 *  error unless it gets its own `error`. */
export type FormErrors = Partial<Record<string, ReactNode>>;
const FormErrorsContext = createContext<FormErrors | null>(null);

/** The error a field shows: its own, else the surrounding Form's for its name. */
export function useFieldError(name: string | undefined, own: ReactNode): ReactNode {
  const errors = useContext(FormErrorsContext);
  if (own != null && own !== false && own !== '') return own;
  return name && errors ? errors[name] : undefined;
}

/** zod-like issues (`safeParse(...).error.issues`: path and message) as Form errors: the first
 *  message per top-level field. zod stays the app's dependency. */
export function formErrors(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> | undefined | null): FormErrors {
  const out: FormErrors = {};
  for (const issue of issues ?? []) {
    const key = issue.path.length ? String(issue.path[0]) : '';
    if (key && out[key] == null) out[key] = issue.message;
  }
  return out;
}

/** Elements a Form counts as invalid: a field's own check (setCustomValidity), a required native
 *  input left empty, and aria-invalid (an error shown, RAC's built-in date checks). One per field. */
function invalidFields(form: HTMLFormElement): HTMLElement[] {
  const seen = new Set<Element>();
  const out: HTMLElement[] = [];
  for (const el of form.querySelectorAll<HTMLElement>(':invalid, [aria-invalid="true"], [data-invalid]')) {
    // RAC's hidden autofill input (aria-hidden) and disabled parts count through their field only
    if (el.matches('form, fieldset') || el.closest('[disabled], [inert], [aria-hidden="true"], [hidden]:not(input)')) continue;
    const field = el.closest('[data-keyboard-reveal]') ?? el;
    if (seen.has(field)) continue;
    seen.add(field);
    out.push(field as HTMLElement);
  }
  return out;
}

/** The element in a field that takes the focus (an input, the first date segment, a button). */
function focusTarget(field: HTMLElement): HTMLElement | null {
  if (field.matches('input:not([type="hidden"]), textarea, select, button, [tabindex="0"]')) return field;
  // The faulty part first (the amount's input, not its sign button before it)
  const faulty = field.querySelector<HTMLElement>(':is(input:not([type="hidden"]), textarea, select, [role="spinbutton"], button):is([aria-invalid="true"], :invalid)');
  if (faulty && !faulty.closest('[aria-hidden="true"]')) return faulty;
  return field.querySelector<HTMLElement>('input:not([type="hidden"]):not([aria-hidden="true"] input):not([tabindex="-1"]), textarea, select, [role="spinbutton"], button:not([tabindex="-1"]), [role="radio"], [tabindex="0"]');
}

export interface FormProps extends Omit<FormHTMLAttributes<HTMLFormElement>, 'onSubmit' | 'onInvalid'> {
  /** Called only when nothing is invalid: no error from `validate`, none in a field. */
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** The form's check (a zod schema through `formErrors`, or plain code): errors by field name. It
   *  runs on submit and, after a submit with errors, on every render: an error goes as soon as it is
   *  fixed. */
  validate?: () => FormErrors | null | undefined;
  /** Errors from elsewhere (the server), shown at once. They inform, they never block: one goes when
   *  its field is changed (native inputs by `name`) and all go on the next submit, until the app
   *  passes a new `errors` object (keep it in state, not as a literal in the render). */
  errors?: FormErrors;
  /** A submit found `count` invalid fields (the app reports it: a toast says how many). The first
   *  one has the focus on a desktop; on a touch screen it is scrolled into view without the
   *  keyboard coming up. */
  onInvalid?: (count: number) => void;
}

/**
 * A form whose fields show their errors under them: by `name` from `validate` or `errors`, and a
 * field's own check (an amount that is no number, a date after `max`) blocks the submit too. Enter
 * in a field submits (a `Button type="submit"` in the form). Native browser bubbles are off
 * (`noValidate`).
 */
export function Form({ onSubmit, validate, errors, onInvalid, children, className, ...rest }: FormProps) {
  const ref = useRef<HTMLFormElement>(null);
  const [attempted, setAttempted] = useState(false);
  const [report, setReport] = useState(0);
  const checked = attempted ? validate?.() ?? {} : {};
  // Server errors already answered: `of` is the object they came in, a new object starts over
  const [gone, setGone] = useState<{ of: FormErrors | undefined; names: ReadonlySet<string> | 'all' }>({ of: undefined, names: new Set() });
  const answered = gone.of === errors ? gone.names : new Set<string>();
  const server = Object.fromEntries(Object.entries(errors ?? {}).filter(([k]) => answered !== 'all' && !answered.has(k)));
  const merged: FormErrors = { ...server, ...checked };
  const named = useRef<string[]>([]);
  const invalid = useRef(onInvalid);
  invalid.current = onInvalid;
  useLayoutEffect(() => {
    const form = ref.current;
    if (!report || !form) return;
    const bad = invalidFields(form);
    if (!bad.length) {
      // An error whose field does not show it (no `name`, or not in the form): never a silent submit
      if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) console.warn(`design: Form has errors no field shows: ${named.current.join(', ')} (give the field this name)`);
      invalid.current?.(named.current.length);
      return;
    }
    const first = bad[0]!;
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    if (touch) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    else focusTarget(first)?.focus();
    invalid.current?.(bad.length);
  }, [report]);
  return (
    <FormErrorsContext.Provider value={merged}>
      <form ref={ref} noValidate className={cx('ds-form', className)} {...rest}
        // A reset button (type="reset") starts over: no errors until the next submit; the fields
        // drop text they kept (useFormReset)
        onReset={(e) => { setAttempted(false); rest.onReset?.(e); }}
        onChange={(e) => {
          rest.onChange?.(e);
          const name = (e.target as unknown as { name?: string }).name;
          if (name && server[name] != null) setGone({ of: errors, names: new Set([...(answered === 'all' ? [] : answered), name]) });
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const found = validate?.() ?? {};
          named.current = Object.keys(found).filter((k) => shown(found[k]));
          // Drawn at once: what is still marked invalid after this is not the server's old answer
          if (errors) flushSync(() => setGone({ of: errors, names: 'all' }));
          setAttempted(true);
          if (named.current.length || invalidFields(e.currentTarget).length) { setReport((n) => n + 1); return; }
          onSubmit(e);
        }}>
        {children}
      </form>
    </FormErrorsContext.Provider>
  );
}

// ---------------------------------------------------------------- phone or not

// Below the tablet breakpoint, and a phone held sideways (short and coarse): the pickers open in
// the module's Sheet; else in a popover at the field
const PHONE_SIDEWAYS_HEIGHT = 500;
const PHONE_QUERY = `(max-width: ${BREAKPOINTS.tablet - 1}px), (pointer: coarse) and (max-height: ${PHONE_SIDEWAYS_HEIGHT}px)`;
function subscribePhone(cb: () => void) {
  const mq = matchMedia(PHONE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
/** Runs `reset` after the form around `el` was reset (a `type="reset"` button), once the app's
 *  own reset (its click handler) has set the values: a field drops the text it kept (an
 *  unreadable amount, a half-typed period) and shows the value again. */
export function useFormReset(el: RefObject<HTMLElement | null>, reset: () => void): void {
  const run = useRef(reset);
  run.current = reset;
  useEffect(() => {
    const form = el.current?.closest('form');
    if (!form) return;
    let timer = 0;
    const on = () => { window.clearTimeout(timer); timer = window.setTimeout(() => run.current()); };
    form.addEventListener('reset', on);
    return () => { form.removeEventListener('reset', on); window.clearTimeout(timer); };
  }, [el]);
}

/** True where a picker opens as a bottom sheet (phone, also sideways), false where a popover. */
export function usePhonePicker(): boolean {
  return useSyncExternalStore(subscribePhone, () => matchMedia(PHONE_QUERY).matches, () => false);
}

/** The gap between a field and its popover: the module's --ds-space-6. */
export function popoverGap(): number {
  return typeof document === 'undefined' ? 0 : resolveLength('--ds-space-6');
}

export interface FieldMessageProps {
  /** The control's id; the line gets `${id}-help` or `${id}-error` for aria-describedby. */
  id: string;
  /** A sentence that helps to fill the control; hidden while there is an error. */
  help?: ReactNode;
  /** The error with its icon; null, false or '' shows none. */
  error?: ReactNode;
}

/** The help or error line under a control (ids `${id}-help`, `${id}-error`), as FieldShell draws
 *  it: for a control whose label the behaviour library renders. */
export function FieldMessage({ id, help, error }: FieldMessageProps) {
  return (
    <>
      {help != null && !error && <p className="ds-field__help" id={`${id}-help`}>{help}</p>}
      {error != null && error !== false && error !== '' && <p className="ds-field__error" id={`${id}-error`}><Icon name="alert" />{error}</p>}
    </>
  );
}

/** True when an error is to be shown (not null, false or ''). */
export const shown = (error: ReactNode): boolean => error != null && error !== false && error !== '';

/** setCustomValidity on the element while `message` is set: a Form (or a native form) will not submit. */
function useValidity(ref: RefObject<HTMLInputElement | null>, message: string | null) {
  useLayoutEffect(() => { ref.current?.setCustomValidity(message ?? ''); }, [ref, message]);
}

// ---------------------------------------------------------------- AmountField

export type AmountFieldProps = FieldFrame & {
  /** The amount, null while the field is empty. With `signed` an expense is negative. */
  value: number | null;
  /** Every typed text that is an amount (at once, not on blur: Enter saves what is shown), null
   *  when emptied. Text that is no amount is not passed on; the field shows why and blocks the form. */
  onChange: (value: number | null) => void;
  /** The currency or unit shown at the number ("CHF", "€", "%"). */
  currency?: string;
  /** Several currencies: the unit becomes a button that switches to the next one. */
  currencies?: readonly string[];
  /** Called with the next currency when the unit button is pressed (with `currencies`). */
  onCurrencyChange?: (code: string) => void;
  /** A −/+ button before the number: an expense or an income. A typed minus (also − or –) sets it,
   *  a typed plus too; the sign follows the value (a reset shows the reset's sign). */
  signed?: boolean;
  /** Large and centred, the currency right at the number (the top of a booking sheet). */
  large?: boolean;
  /** Fraction digits allowed and shown (default 2); more is an error, never rounded. */
  decimals?: number;
  /** The locale the amount is shown in once left (default de-CH, "1’234.50"); every keyboard's mark is read. */
  locale?: string;
  /** The input's name: a Form's errors by name reach it. */
  name?: string;
  id?: string;
  /** The muted text in the empty field; default 0 in the field's format ("0.00"). */
  placeholder?: string;
  /** Shows the amount but cannot be edited. */
  disabled?: boolean;
  /** An empty field blocks the form's submit. */
  required?: boolean;
  /** Takes the focus when it appears (the top of a booking sheet). */
  autoFocus?: boolean;
  /** Called when the field is left. */
  onBlur?: () => void;
  /** The field's own error while its text is no amount (null when it is again). */
  onValidityChange?: (error: string | null) => void;
  /** This field's own words over the FormTextProvider's (errors, the sign button). */
  text?: Partial<FormText>;
};

/**
 * An amount: the decimal keypad, every keyboard's mark ("1234,50", "1.234,50", "1'234.50", pasted
 * "CHF 1'234.50"), shown as 1’234.50 once left. Consistent with NumberField: a number in, a number
 * out, the typed text kept while it is no amount.
 */
export function AmountField({ label, help, error: ownError, className, value, onChange, currency, currencies, onCurrencyChange, signed, large, decimals = 2, locale = 'de-CH', name, id, placeholder, disabled, required, autoFocus, onBlur, onValidityChange, text: words }: AmountFieldProps) {
  const t = useFormText(words);
  const auto = useId();
  const fid = id ?? auto;
  const input = useRef<HTMLInputElement>(null);
  const fmt = (v: number) => formatNumberInput(signed ? Math.abs(v) : v, { locale, decimals });
  const [draft, setDraft] = useState(() => (value == null ? '' : fmt(value)));
  const [ownSign, setOwnSign] = useState<1 | -1>(value != null && value < 0 ? -1 : 1);
  // The sign follows the value; only an empty field (or 0) keeps the button's own
  const sign: 1 | -1 = signed && value != null && value !== 0 ? (value < 0 ? -1 : 1) : ownSign;
  const readOf = (s: string) => readAmount(s, { locale, decimals });
  const messageOf = (s: string): string | null => {
    const r = readOf(s);
    if (r.state === 'invalid') return t.notANumber;
    if (r.state === 'decimals') return t.tooManyDecimals(decimals);
    if (r.state === 'ambiguous') return t.ambiguous(formatAmount(r.whole, { locale, decimals: 0 }));
    return null;
  };
  const valueOf = (s: string, sg: 1 | -1): number | null | undefined => {
    const r = readOf(s);
    if (r.state === 'empty') return null;
    if (r.state !== 'ok') return undefined;
    return signed ? sg * Math.abs(r.value) : r.value;
  };
  // A value from outside (a reset, a loaded entry) replaces the text unless the text says it already
  const last = useRef(value);
  // A stored value with more fraction digits than `decimals` (an older entry) is shown as it is and
  // is no error until the person edits it: the field never rounds, and never blames a value it got
  const [edited, setEdited] = useState(false);
  if (last.current !== value) {
    last.current = value;
    if (valueOf(draft, sign) !== value) { setDraft(value == null ? '' : fmt(value)); setEdited(false); }
  }
  const valueNow = useRef(value);
  valueNow.current = value;
  useFormReset(input, () => {
    const v = valueNow.current;
    setDraft(v == null ? '' : fmt(v));
    setEdited(false);
    setOwnSign(v != null && v < 0 ? -1 : 1);
  });
  const bad = !edited && readOf(draft).state === 'decimals' ? null : messageOf(draft);
  useValidity(input, bad);
  const reported = useRef<string | null>(null);
  const validity = useRef(onValidityChange);
  validity.current = onValidityChange;
  useEffect(() => {
    if (reported.current === bad) return;
    reported.current = bad;
    validity.current?.(bad);
  }, [bad]);
  const formError = useFieldError(name, ownError);
  const error = bad ?? formError;
  const push = (v: number | null) => { last.current = v; if (v !== value) onChange(v); };
  const typed = (raw: string) => {
    let s = raw;
    let sg = sign;
    if (signed) {
      // A typed sign sets the button and leaves the text: never dropped, never a silent +
      const m = /^\s*([-−–+])\s*/.exec(s);
      if (m) { sg = m[1] === '+' ? 1 : -1; setOwnSign(sg); s = s.slice(m[0].length); }
    }
    setDraft(s);
    setEdited(true);
    const v = valueOf(s, sg);
    if (v !== undefined) push(v);
  };
  const flip = () => {
    const sg: 1 | -1 = sign < 0 ? 1 : -1;
    setOwnSign(sg);
    const v = valueOf(draft, sg);
    if (v != null) push(v);
  };
  const tidy = () => { const v = valueOf(draft, sign); if (v != null) setDraft(fmt(v)); };
  const multi = currencies && currencies.length > 1 && onCurrencyChange;
  const unit = currency ?? currencies?.[0];
  const signText = sign < 0 ? t.negative : t.positive;
  return (
    <FieldShell id={fid} label={label} help={help} error={error} className={cx('ds-amountfield', large && 'ds-amountfield--large', className)}>
      <div className="ds-field__control ds-amountfield__control" data-negative={signed && sign < 0 ? '' : undefined} data-invalid={shown(error) ? '' : undefined}>
        {signed && (
          <button type="button" className="ds-amountfield__sign" disabled={disabled} aria-label={`${signText}, ${t.switchTo(sign < 0 ? t.positive : t.negative)}`}
            onMouseDown={(e) => e.preventDefault()} onClick={flip}>
            {sign < 0 ? '−' : '+'}
          </button>
        )}
        <input ref={input} id={fid} name={name} className="ds-amountfield__input" type="text" inputMode="decimal" autoComplete="off" enterKeyHint="done" spellCheck={false}
          placeholder={placeholder ?? formatNumberInput(0, { locale, decimals })} value={draft} disabled={disabled} required={required} autoFocus={autoFocus}
          aria-invalid={shown(error) ? true : undefined}
          aria-describedby={joinIds(shown(error) ? `${fid}-error` : help != null ? `${fid}-help` : undefined, unit != null && `${fid}-unit`, signed && `${fid}-sign`)}
          onChange={(e) => typed(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) tidy(); }}
          onBlur={() => { tidy(); onBlur?.(); }} />
        {signed && <span className="ds-sr" id={`${fid}-sign`}>{signText}</span>}
        {unit != null && (multi ? (
          <button type="button" className="ds-amountfield__unit" id={`${fid}-unit`} disabled={disabled} aria-label={t.currency(unit)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { const list = currencies!; onCurrencyChange!(list[(list.indexOf(unit) + 1) % list.length] ?? unit); }}>
            {unit}<Icon name="chevD" />
          </button>
        ) : <span className="ds-amountfield__unit ds-amountfield__unit--static" id={`${fid}-unit`}>{unit}</span>)}
      </div>
    </FieldShell>
  );
}

// ================================================================ AI, suggestion, hero, prose, toasts

export interface KiPlaceProps {
  /** The AI works right now (from the app's state: a running job, an open run); the light edge
   *  shows only then. */
  busy: boolean;
  /** Words while it works ("Paper reads 3 documents"); without it the done words stay. */
  busyText?: ReactNode;
  /** Words when done (the result or the way in). */
  children: ReactNode;
  /** The symbol before the words (default zap). */
  icon?: IconLike;
  /** Makes the card a link to this URL. */
  href?: string;
  /** Makes the card a button (without `href`). */
  onClick?: () => void;
  /** A slim pill (an input or a link) instead of a card. */
  pill?: boolean;
  className?: string;
}

/** The place where the AI works on a page, a card or a slim pill: a light edge and a text while it
 *  runs, then its result. With `href` or `onClick` the whole card is the way in. */
export function KiPlace({ busy, busyText, children, icon = 'zap', href, onClick, pill, className }: KiPlaceProps) {
  const inner = (
    <>
      {renderIcon(icon)}
      {busyText != null && <span data-ki-busy="">{busyText}</span>}
      <span data-ki-done={busyText != null ? '' : undefined}>{children}</span>
    </>
  );
  return (
    <div className={cx('ds-ki', pill && 'ds-ki--pill', className)} aria-busy={busy} aria-live="polite">
      <span className="ds-ki__edge" aria-hidden="true" />
      {href != null ? <a className="ds-ki__card" href={href}>{inner}</a> : onClick ? <button type="button" className="ds-ki__card" onClick={onClick}>{inner}</button> : <div className="ds-ki__card">{inner}</div>}
    </div>
  );
}

export interface SuggestCardProps {
  /** What kind of suggestion, after a zap icon ("Kategorie"). */
  kind: ReactNode;
  /** The AI is not sure: an alert icon instead of the zap, in the warning tone. */
  unsure?: boolean;
  /** The current value, struck through before an arrow; absent for a new value. */
  from?: ReactNode;
  /** The suggested value, bold. */
  to: ReactNode;
  /** A muted line on where the suggestion comes from ("aus 3 ähnlichen Buchungen"). */
  source?: ReactNode;
  /** The buttons in a row (accept, reject). */
  actions: ReactNode;
  className?: string;
}

/** One suggestion of the AI, from the old to the new value with its source, to accept or reject. */
export function SuggestCard({ kind, unsure, from, to, source, actions, className }: SuggestCardProps) {
  return (
    <div className={cx('ds-suggest', className)}>
      <span className="ds-suggest__kind" data-unsure={unsure ? '' : undefined}><Icon name={unsure ? 'alert' : 'zap'} />{kind}</span>
      <span className="ds-suggest__change">{from != null && <><s>{from}</s><Icon name="arrowRight" /></>}<strong>{to}</strong></span>
      {source != null && <span className="ds-suggest__source">{source}</span>}
      <div className="ds-actions--row">{actions}</div>
    </div>
  );
}

const HeadingLevelContext = createContext<1 | 2 | 3 | 4>(1);

export interface HeadingLevelProps {
  /** The heading level of the page titles inside: 1 to 4. */
  level: 1 | 2 | 3 | 4;
  /** The page or preview. */
  children?: ReactNode;
}

/** The level of the page titles inside (Hero, LargeTitle): h1 by default. Where a page is shown
 *  inside another one (a preview in documentation, a page in a dialog), level 2 or 3 keeps one h1
 *  per document; the look stays the same. */
export function HeadingLevel({ level, children }: HeadingLevelProps) {
  return <HeadingLevelContext.Provider value={level}>{children}</HeadingLevelContext.Provider>;
}

/** The tag of a page title under the nearest HeadingLevel (h1 without one). */
export function usePageHeading(): 'h1' | 'h2' | 'h3' | 'h4' {
  return `h${useContext(HeadingLevelContext)}` as 'h1' | 'h2' | 'h3' | 'h4';
}

export interface HeroProps {
  /** A muted line above the title (the kind or the parent: "Rechnung", "Konto"). */
  over?: ReactNode;
  /** The detail's name, the page heading (h1 under the nearest HeadingLevel). */
  title: ReactNode;
  /** The line under the title (often a hero Amount, or a date). */
  sub?: ReactNode;
  /** The detail's figure, 28 high under the title (an `Amount size` is not needed: the invoice's sum,
   *  the balance). With it, `sub` and `tags` stand on one line under the figure. */
  value?: ReactNode;
  /** Marks (Status, Stamp, chips): on one line with a `sub` of plain words, else a row under it. */
  tags?: ReactNode;
  /** Links to the detail's parts or related pages, under the tags. */
  jumps?: ReactNode;
  /** The detail's buttons, right of the head in the head's control height. */
  actions?: ReactNode;
  /** A ref to the title (focus it after navigation; useLargeTitle collapses the top bar by it). */
  titleRef?: RefObject<HTMLHeadingElement | null>;
  className?: string;
}

/** The head of a detail: over-line, title (it takes the focus after navigation), `value` (its figure), sub-line, tags, jumps (links under it) and `actions`
 *  (the detail's buttons, on the right of the head in the head's control height; a split's detail
 *  has no page head of its own). */
export function Hero({ over, title, value, sub, tags, jumps, actions, titleRef, className }: HeroProps) {
  const Title = usePageHeading();
  // State and date share a line; a `sub` with more than words (an amount, links) keeps its own
  const oneLine = value != null || (typeof sub === 'string' && tags != null);
  return (
    <header className={cx('ds-hero', className)}>
      {over != null && <div className="ds-hero__over">{over}</div>}
      <Title ref={titleRef} className="ds-hero__title" tabIndex={-1}>{title}</Title>
      {value != null && <div className="ds-hero__value">{value}</div>}
      {oneLine ? (sub != null || tags != null) && <div className="ds-hero__line">{tags}{sub != null && <span>{sub}</span>}</div> : (
        <>
          {sub != null && <div className="ds-hero__sub">{sub}</div>}
          {tags != null && <div className="ds-hero__tags">{tags}</div>}
        </>
      )}
      {jumps != null && <div className="ds-hero__jumps">{jumps}</div>}
      {actions != null && <div className="ds-hero__actions">{actions}</div>}
    </header>
  );
}

/** Running text (a note, a help page) at the reading measure with the kit's heads, lists and
 *  links. */
export function Prose({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('ds-prose', className)}>{children}</div>;
}

/** The toast module's region in this look, and the host of `confirmSheet`. Mount it once. */
export function Toasts({ label }: {
  /** The region's name for screen readers, the app's word ("Mitteilungen"). */
  label: string;
}) {
  return <><ToastRegion className="ds-toasts" toastClassName="ds-toast" label={label} /><ConfirmHost /></>;
}

// ================================================================ Asking back

export interface ConfirmOptions {
  /** The question, with the thing's name ("„Strom Dezember“ löschen?"). */
  title: ReactNode;
  /** What happens then, in a sentence ("Der Beleg wird auch aus Paper entfernt."). */
  text?: ReactNode;
  /** The button that does it: the verb ("Löschen"), never "OK" or "Ja". */
  confirm: string;
  /** The way out (default "Abbrechen"); also the name of the × button. */
  cancel?: string;
  /** The action destroys something: the button is red. */
  danger?: boolean;
}

interface ConfirmRequest extends ConfirmOptions { id: number; returnFocus: HTMLElement | null; settle: (yes: boolean) => void }
let confirmQueue: readonly ConfirmRequest[] = [];
let confirmSeq = 0;
/** Where the last question gives the focus back, for one that follows it at once (its own button is gone then). */
let confirmBack: { el: HTMLElement | null; settled: number } = { el: null, settled: 0 };
const confirmListeners = new Set<() => void>();
const NO_CONFIRMS: readonly ConfirmRequest[] = [];
function setConfirms(next: readonly ConfirmRequest[]) { confirmQueue = next; for (const l of confirmListeners) l(); }
function subscribeConfirms(l: () => void) { confirmListeners.add(l); return () => { confirmListeners.delete(l); }; }

/** Asks back in the module's sheet and answers true or false: `if (!(await confirmSheet({ title:
 *  '„Strom“ löschen?', confirm: 'Löschen', danger: true }))) return;` in place of `confirm()`.
 *  Escape, ×, the scrim and Cancel answer false; a second question waits for the first. Only for
 *  what cannot be undone (money, sending, deleting for good); else act and offer "Rückgängig" in a
 *  toast. Needs `Toasts` in the page (it hosts the sheet); without it the browser asks. */
export function confirmSheet(options: ConfirmOptions): Promise<boolean> {
  if (confirmListeners.size === 0) {
    const words = [options.title, options.text].filter((w) => typeof w === 'string').join('\n\n');
    return Promise.resolve(typeof window !== 'undefined' && window.confirm(words || options.confirm));
  }
  return new Promise((resolve) => {
    const id = ++confirmSeq;
    const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const follows = active ? active.closest('.ds-confirm') != null : confirmQueue.length > 0 || Date.now() - confirmBack.settled < 500;
    const returnFocus = follows ? confirmBack.el : active;
    confirmBack = { el: returnFocus, settled: 0 };
    setConfirms([...confirmQueue, {
      ...options, id, returnFocus,
      settle: (yes) => { confirmBack.settled = Date.now(); setConfirms(confirmQueue.filter((r) => r.id !== id)); resolve(yes); },
    }]);
  });
}

function ConfirmHost() {
  const queue = useSyncExternalStore(subscribeConfirms, () => confirmQueue, () => NO_CONFIRMS);
  const current = queue[0];
  // The last question stays in the sheet while it slides out
  const [last, setLast] = useState<ConfirmRequest | undefined>(undefined);
  if (current && current !== last) setLast(current);
  if (!last) return null;
  return <ConfirmSheet key={last.id} request={last} open={current === last} />;
}

function ConfirmSheet({ request: r, open }: { request: ConfirmRequest; open: boolean }) {
  const back = useRef(r.returnFocus);
  const cancel = r.cancel ?? 'Abbrechen';
  return (
    <Sheet open={open} onClose={() => r.settle(false)} title={r.title} closeLabel={cancel} returnFocus={back} className="ds-confirm"
      foot={<ButtonRow><Button variant="secondary" onClick={() => r.settle(false)}>{cancel}</Button><Button variant={r.danger ? 'danger' : 'primary'} onClick={() => r.settle(true)}>{r.confirm}</Button></ButtonRow>}>
      {r.text != null && <p className="ds-confirm__text">{r.text}</p>}
    </Sheet>
  );
}

// ================================================================ Leads drawn by the module

export interface CalendarLeadProps {
  /** The month, short ("Mär"), small in the app colour. */
  month: ReactNode;
  /** The day of the month ("14"). */
  day: ReactNode;
  /** Makes the lead an image with this name ("14. März"); without it decorative. */
  label?: string;
}

/** A calendar sheet as a row lead (a date: appointment, due date): the month small in the app
 *  colour, the day under it; fits the 44 lead column. */
export function CalendarLead({ month, day, label }: CalendarLeadProps) {
  return (
    <span className="ds-datelead" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <span className="ds-datelead__month">{month}</span>
      <span className="ds-datelead__day">{day}</span>
    </span>
  );
}

export interface PageLeadProps {
  /** The thumbnail's URL; without it drawn lines stand for the page. */
  src?: string;
  /** Makes the lead an image with this name; without it decorative. */
  label?: string;
}

/** A page preview as a row lead (a document): a thumbnail when there is one, else drawn lines. */
export function PageLead({ src, label }: PageLeadProps) {
  return (
    <span className="ds-pagelead" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {src ? <img src={src} alt="" /> : <><span /><span /><span /><span /><span /></>}
    </span>
  );
}

export interface LogoLeadProps {
  /** The logo's URL. */
  src: string;
  /** The logo's alt text; default '' (decorative, the row names the bank or shop). */
  alt?: string;
}

/** A logo of any shape (a bank, a shop) as a row lead: one fixed frame (`--ds-logolead-size`, 40),
 *  and wide, tall and square logos fill the same optical area, so a list of them looks even. */
export function LogoLead({ src, alt = '' }: LogoLeadProps) {
  const [ar, setAr] = useState<number | null>(null);
  return (
    <span className="ds-logolead" style={ar ? ({ '--ds-logo-ar': ar } as Vars) : undefined}>
      <img src={src} alt={alt} onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth && i.naturalHeight) setAr(i.naturalWidth / i.naturalHeight); }} />
    </span>
  );
}

export interface TrendProps {
  /** The change, signed (5.95 for +5.95 %); its sign gives the arrow and the colour. */
  value: number;
  /** Digits after the decimal mark (default 2); a value that rounds to 0 is flat. */
  decimals?: number;
  /** The number format's locale (default de-CH). */
  locale?: string;
  /** The unit after the number (default "%"). */
  unit?: string;
  /** Spoken before the change ("seit Vormonat: plus 5.95 %"). */
  label?: string;
  /** The spoken words for the direction (default plus and minus). */
  words?: { up: string; down: string };
  /** Which direction is good: up (default) is green when rising, down (costs, debt) green when falling. */
  good?: 'up' | 'down';
  /** The change as the app writes it (an amount) instead of the percentage; `value` still gives the direction. */
  text?: string;
  /** A muted line beside the pill ("ggü. 2025"), under it when narrow. */
  context?: ReactNode;
}

/** A change as a pill: a circled arrow and the percentage ("↑ 5.95 %"), green up, red down, muted
 *  at zero. Written in the locale's numbers (de-CH); read out as "plus 5.95 %" or "minus …".
 *  `label` replaces the spoken words before the number (e.g. "seit Vormonat").
 *  `good="down"` (F146): a fall is good (costs, debt, prices): up is red, down green, the arrow
 *  still shows the direction. `text`: the change as the app writes it (an amount, "1’234 €", with
 *  the app's own currency and sign rules) instead of the percentage; `value` still gives the
 *  direction. `context`: a muted line beside the pill ("ggü. 2025"), wrapping under it when narrow. */
export function Trend({ value, decimals = 2, locale, unit = '%', label, words = { up: 'plus', down: 'minus' }, good = 'up', text, context }: TrendProps) {
  const zero = text != null ? value === 0 : Number(Math.abs(value).toFixed(decimals)) === 0;
  const tone = zero ? 'flat' : value > 0 ? 'up' : 'down';
  const number = formatAmount(Math.abs(value), { decimals, locale });
  const shown = text ?? `${number}\u00a0${unit}`;
  const said = `${tone === 'up' ? `${words.up} ` : tone === 'down' ? `${words.down} ` : ''}${text ?? `${number} ${unit}`}`;
  const pill = (
    <>
    <span className="ds-trend" data-tone={tone} data-good={good === 'down' ? 'down' : undefined} aria-hidden="true">
      <span className="ds-trend__arrow">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          {tone === 'flat' ? <path d="M2.5 6h7M7 3.5 9.5 6 7 8.5" /> : tone === 'up' ? <path d="M6 9.5v-7M3.5 5 6 2.5 8.5 5" /> : <path d="M6 2.5v7M3.5 7 6 9.5 8.5 7" />}
        </svg>
      </span>
      <span>{shown}</span>
    </span>
    {/* Read out beside the pill (inside, a screen reader would also meet the bare digits) */}
    <span className="ds-sr">{label ? `${label}: ${said}` : said}</span>
    </>
  );
  if (context == null) return pill;
  return <span className="ds-trendline">{pill}<span className="ds-trendline__context">{context}</span></span>;
}

// ================================================================ Layout: breakpoint, figure, views, table, split

// One resize listener for every useBreakpoint; the width is read once per resize, not per render
// (a read per component would lay out the page once each).
let viewportWidth = -1;
const breakpointListeners = new Set<() => void>();
const onViewportResize = () => { viewportWidth = window.innerWidth; for (const l of breakpointListeners) l(); };
function subscribeBreakpoint(listener: () => void): () => void {
  if (!breakpointListeners.size) window.addEventListener('resize', onViewportResize);
  breakpointListeners.add(listener);
  return () => {
    breakpointListeners.delete(listener);
    if (!breakpointListeners.size) window.removeEventListener('resize', onViewportResize);
  };
}
function clientBreakpoint(): Breakpoint {
  if (viewportWidth < 0 || !breakpointListeners.size) viewportWidth = window.innerWidth;
  return breakpointOf(viewportWidth);
}
const serverBreakpoint = (): Breakpoint => 'phone';

/** The current layout breakpoint (BREAKPOINTS in design-core, the --ds-bp-* tokens), followed on
 *  resize. Layout itself is CSS; this is for what CSS cannot switch (segment or tabs, list or
 *  list with detail). A prerendered page gets the phone layout on the server and while hydrating,
 *  then the window's (no hydration mismatch). */
export function useBreakpoint(): Breakpoint {
  return useSyncExternalStore(subscribeBreakpoint, clientBreakpoint, serverBreakpoint);
}

/**
 * The chart palette (`chartPalette` in design-core: series, ink, lines, surfaces as hex) for a
 * canvas chart, read again whenever `data-theme`, `data-brand`, the presets or the inline brand
 * values on <html> change, and when the system turns dark. `scope`: an element inside a dark
 * preview (its mode wins).
 */
export function useChartPalette(scope?: RefObject<Element | null>): ChartPalette | null {
  const [palette, setPalette] = useState<ChartPalette | null>(null);
  useLayoutEffect(() => {
    const read = () => setPalette(chartPalette(scope?.current ?? undefined));
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-brand', 'style', 'class'] });
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', read);
    return () => { observer.disconnect(); dark.removeEventListener('change', read); };
  }, [scope]);
  return palette;
}

export interface FigureProps {
  /** The figure's name, its heading (an h2). */
  label: ReactNode;
  /** Controls on the label's line (an inline Segment for the period). */
  tools?: ReactNode;
  /** The value (a hero Amount). */
  value: ReactNode;
  /** The change under the value (a Trend). */
  delta?: ReactNode;
  /** The course under it (a Spark, a chart). */
  children?: ReactNode;
  className?: string;
}

/** A figure: its label with tools on one line (an inline Segment for the period), the value, a
 *  change and a course (Spark) under it. */
export function Figure({ label, tools, value, delta, children, className }: FigureProps) {
  return (
    <section className={cx('ds-figure', className)}>
      <div className="ds-figure__head">
        <h2 className="ds-figure__label">{label}</h2>
        {tools}
      </div>
      <div>{value}</div>
      {delta != null && <p className="ds-figure__delta">{delta}</p>}
      {children}
    </section>
  );
}

/** A view of ViewSwitch: `id` (as Tabs) or `value` (as Segment's options), the same list either way. */
export type ViewItem = { label: string; count?: ReactNode; href?: string } & ({ id: string; value?: never } | { value: string; id?: never });

export interface ViewSwitchProps {
  /** The views: `id` or `value`, label, an optional count, and `href` when the views are routes. */
  items: ViewItem[];
  /** The id of the current view. */
  value: string;
  /** Called with the chosen view's id (on a phone also for route views: navigate there). */
  onChange: (id: string) => void;
  /** The control's name for screen readers ("Ansicht"). */
  label: string;
  /** The tabs' id prefix (Tabs `idBase`), for the panels' aria-labelledby. */
  idBase?: string;
  /** The app router's link component for `href` views (Tabs `link`). */
  link?: TabsLink;
}

/** Views as a segment on a phone and text tabs beside the sidebar. Views that are routes give each
 *  item an `href` (and `link`): beside the sidebar a nav of links; on a phone the segment calls
 *  `onChange`, where the app navigates. */
export function ViewSwitch({ items, value, onChange, label, idBase, link }: ViewSwitchProps) {
  const bp = useBreakpoint();
  const views = items.map((i) => ({ id: i.id ?? i.value ?? '', label: i.label, count: i.count, href: i.href }));
  if (bp === 'phone' || bp === 'tablet') {
    return <Segment label={label} value={value} onChange={onChange} options={views.map((i) => ({ value: i.id, label: i.label, count: i.count }))} wide={items.length > 4} />;
  }
  return <Tabs label={label} value={value} onChange={onChange} items={views} idBase={idBase} link={link} />;
}

export interface TableColumn<R> {
  id: string;
  head: ReactNode;
  cell: (row: R) => ReactNode;
  /** Figures: right aligned, numeric font. */
  num?: boolean;
  /** Text that may wrap (a description). */
  wrap?: boolean;
  /** The column's width from the tokens (--ds-col-*); without it the column shares the rest.
   *  Fixed widths make two tables of one kind line up. */
  width?: 'date' | 'amount' | 'short' | 'medium';
  /** The column steps aside on a narrow table so the title keeps --ds-col-title-min: 1 below
   *  --ds-cq-table-1 (740), 2 below --ds-cq-table-2 (620). Its data belongs elsewhere too (the
   *  detail, a side column). */
  drop?: 1 | 2;
}

/** A table wider than its box stays reachable: `data-wide` (and tabindex 0) on the wrap while the table runs past it
 *  (the wrap then scrolls sideways with a thin bar and a fading end, data-more-start/-end); a table
 *  that fits keeps its head sticky to the page. For an app's own `.ds-table-wrap` too. */
export function useTableReach(ref: RefObject<HTMLElement | null>): void {
  useScrollEdges(ref);
  useEffect(() => {
    const el = ref.current;
    const table = el?.firstElementChild as HTMLElement | null;
    if (!el || !table || typeof ResizeObserver === 'undefined') return undefined;
    const fit = () => {
      const wide = table.offsetWidth > el.clientWidth + 1;
      el.toggleAttribute('data-wide', wide);
      // A box that scrolls is a stop of the Tab order, so a keyboard can scroll it too
      if (wide && !el.hasAttribute('tabindex')) el.tabIndex = 0;
      else if (!wide && el.tabIndex === 0 && !el.hasAttribute('data-keep-tabindex')) el.removeAttribute('tabindex');
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    ro.observe(table);
    return () => ro.disconnect();
  }, [ref]);
}

const TABLE_COL = { date: 'var(--ds-col-date)', amount: 'var(--ds-col-amount)', short: 'var(--ds-col-short)', medium: 'var(--ds-col-medium)', title: 'var(--ds-col-title-min)' } as const;

export interface TableProps<R> {
  /** The columns: id, head, cell renderer, and optional num, wrap, width and drop. */
  columns: TableColumn<R>[];
  /** The data, one row each. */
  rows: R[];
  /** A row's stable key. */
  rowKey: (row: R) => string;
  /** The table's name for screen readers ("Buchungen"). */
  label: string;
  /** A last row of sums that belongs to the columns: a cell per column id ("Total", an Amount). */
  foot?: Partial<Record<string, ReactNode>>;
  /** Called with the row on a click, Enter or Space; makes every row a Tab stop. */
  onRow?: (row: R) => void;
  className?: string;
}

/** A control inside a clickable row (a button, a link, a field) keeps its press to itself. */
function inControl(target: EventTarget, row: Element): boolean {
  const hit = target instanceof Element ? target.closest('a, button, input, select, textarea, label, [role="button"], [role="checkbox"], [role="switch"]') : null;
  return hit != null && row.contains(hit);
}

/** A table in a box (wide screens; a phone shows the same data as rows). The head stays in view
 *  while the page scrolls; a wide table scrolls sideways in its box (useTableReach). With `onRow`
 *  every row is a stop of the Tab order: Enter or Space opens it as a click does. */
export function Table<R>({ columns, rows, rowKey, label, foot, onRow, className }: TableProps<R>) {
  const wrap = useRef<HTMLDivElement>(null);
  useTableReach(wrap);
  // The narrowest the table gets: the kept columns' widths and --ds-col-title-min for each column
  // without one (the dropped ones are gone by then); a narrower box scrolls sideways instead of
  // tearing the title into letters
  const min = columns.filter((c) => !c.drop).map((c) => TABLE_COL[c.width ?? 'title']).join(' + ');
  return (
    <div ref={wrap} className={cx('ds-table-wrap', 'edge-fade', className)}>
      <table className="ds-table" aria-label={label} style={{ '--ds-table-min': `calc(${min})` } as Vars}>
        <colgroup>{columns.map((c) => <col key={c.id} data-width={c.width} data-drop={c.drop} />)}</colgroup>
        <thead>
          <tr>{columns.map((c) => <th key={c.id} scope="col" data-num={c.num ? '' : undefined} data-drop={c.drop}>{c.head}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} data-clickable={onRow ? '' : undefined} tabIndex={onRow ? 0 : undefined} onClick={onRow ? (e) => { if (!inControl(e.target, e.currentTarget)) onRow(r); } : undefined}
              onKeyDown={onRow ? (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRow(r); } } : undefined}>
              {columns.map((c) => <td key={c.id} data-num={c.num ? '' : undefined} data-drop={c.drop} className={c.wrap ? 'ds-table__wrap' : undefined}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
        {foot && <tfoot><tr>{columns.map((c) => <td key={c.id} data-num={c.num ? '' : undefined} data-drop={c.drop}>{foot[c.id]}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}

export interface SplitViewProps {
  /** The list column. */
  list: ReactNode;
  /** The chosen entry (or a placeholder) beside the list. */
  detail: ReactNode;
  /** Below the split breakpoint: the detail alone instead of the list (an entry is open). */
  detailOnly?: boolean;
  /** The detail region's name for screen readers. */
  label?: string;
  /** narrow (default): a 380 list beside the detail; wide: 1fr to 1.12fr for rich rows. */
  variant?: 'narrow' | 'wide';
  /** From the split on, the detail scrolls in its own box as high as the window. */
  detailScroll?: boolean;
  /** Actions at the detail's bottom (stays there with `detailScroll` or `panes`). */
  detailFoot?: ReactNode;
  /** From the split on, list and detail are two window-high columns with their own scrollers. */
  panes?: boolean;
  /** A ref to the list's scroller (to scroll the chosen entry into view). */
  listRef?: Ref<HTMLDivElement>;
  className?: string;
}

/** List and detail side by side from the split breakpoint; below it the list alone, or the detail
 *  alone when `detailOnly` (the app's route opened one entry). `narrow`: a 380 list and the detail
 *  (mail, documents); `wide`: 1fr to 1.12fr for rich rows (Omni inbox).
 *
 *  `detailScroll`: from the split on, the detail scrolls in its own box (as high as the window
 *  below the sticky edge) beside a long list, for long reading views; `detailFoot` stays at its
 *  bottom (the actions on what is read). Below the split the detail is a page as before, the foot
 *  after it.
 *
 *  `panes` (F135, a reader beside its list as in Mail): from the split on, list and detail are two
 *  columns as high as the window under the sticky edge, each with its own scroller, a hairline
 *  between them instead of the detail's card; the page above them (the title) scrolls away first.
 *  The list keeps its scroll position while entries open beside it, and per history entry like the
 *  shell's main (F162: Back to the page brings the list back where it was, also when its rows come
 *  later); `listRef` reaches its scroller (to scroll the chosen entry into view). Below the split as
 *  without it. */
export function SplitView({ list, detail, detailOnly, label, variant = 'narrow', detailScroll, detailFoot, panes, listRef, className }: SplitViewProps) {
  const pane = useRef<HTMLDivElement | null>(null);
  useScrollMemory(pane, !!panes, 'ds-split-list');
  const setList = useCallback((el: HTMLDivElement | null) => {
    pane.current = el;
    if (typeof listRef === 'function') listRef(el);
    else if (listRef) (listRef as { current: HTMLDivElement | null }).current = el;
  }, [listRef]);
  return (
    <div className={cx('ds-split', variant === 'wide' && 'ds-split--wide', detailScroll && !panes && 'ds-split--scroll', panes && 'ds-split--panes', className)}>
      <div className="ds-split__list" ref={setList}>{list}</div>
      <section className="ds-split__detail" aria-label={label} data-alone={detailOnly ? '' : undefined}>
        {detailScroll || panes || detailFoot != null ? <><div className="ds-split__scroll">{detail}</div>{detailFoot != null && <div className="ds-split__foot">{detailFoot}</div>}</> : detail}
      </section>
    </div>
  );
}

// ================================================================ Media tiles, shelf, lightbox

export interface MediaTileProps {
  /** The picture (an <img>, a cover); `ratio` its shape (1 square, 16/9, 2/3 a poster). */
  art: ReactNode;
  /** The title under the picture. */
  title: ReactNode;
  /** A muted line under the title (the artist, the year). */
  subtitle?: ReactNode;
  /** The picture's width to height (default 1, square). */
  ratio?: number;
  /** A round picture (a person, an artist). */
  round?: boolean;
  /** A small mark on the picture's corner (a count, "neu"): text, on its own surface. */
  badge?: ReactNode;
  /** Makes the tile a link to this URL. */
  href?: string;
  /** Makes the tile a button (or runs with the link). */
  onClick?: () => void;
  /** The app router's link component for `href`; default a plain <a>. */
  link?: TabsLink;
  className?: string;
}

/** A picture with its title under it (an album, a book, a film): a link or a button as a whole. */
export function MediaTile({ art, title, subtitle, ratio, round, badge, href, onClick, link, className }: MediaTileProps) {
  const style: Vars | undefined = ratio ? { '--ds-media-ratio': ratio } : undefined;
  const inner = (
    <>
      <span className={cx('ds-media__art', round && 'ds-media__art--round')} style={style}>{art}{badge != null && <span className="ds-media__badge">{badge}</span>}</span>
      <span className="ds-media__title">{title}</span>
      {subtitle != null && <span className="ds-media__sub">{subtitle}</span>}
    </>
  );
  const cls = cx('ds-media', className);
  if (href != null) return link ? <>{link({ href, className: cls, children: inner, onClick })}</> : <a href={href} className={cls} onClick={onClick}>{inner}</a>;
  if (onClick) return <button type="button" className={cls} onClick={onClick}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

export interface ShelfProps {
  /** The list's name for screen readers (usually the section head's words). */
  label: string;
  /** The media tiles, one list item each. */
  children: ReactNode;
  className?: string;
}

/** A row of media tiles that scrolls sideways (edge fade, snap), under its section head. */
export function Shelf({ label, children, className }: ShelfProps) {
  const ref = useRef<HTMLUListElement>(null);
  useScrollEdges(ref);
  return <ul ref={ref} className={cx('ds-shelf', 'edge-fade', className)} aria-label={label}>{Children.map(children, (c) => (c == null ? null : <li>{c}</li>))}</ul>;
}

export interface TileGridProps {
  /** The list's name for screen readers. */
  label?: string;
  /** The media tiles, one list item each. */
  children: ReactNode;
  className?: string;
}

/** Media tiles in as many columns as fit (--ds-media-tile-min). */
export function TileGrid({ label, children, className }: TileGridProps) {
  return <ul className={cx('ds-tilegrid', className)} aria-label={label}>{Children.map(children, (c) => (c == null ? null : <li>{c}</li>))}</ul>;
}

export interface LightboxProps {
  /** Shown or not; the app owns the state. */
  open: boolean;
  /** Called on ×, Escape or a tap outside the picture; set `open` to false there. */
  onClose: () => void;
  /** The picture's URL. */
  src: string;
  /** The picture's alt text, also the dialog's name. */
  alt: string;
  /** A line under the picture. */
  caption?: ReactNode;
  /** The close button's name ("Schliessen"). */
  closeLabel: string;
  className?: string;
}

/** A picture large over the page (a modal <dialog>: top layer, Escape and a tap outside close,
 *  focus returns). `caption` under it. */
export function Lightbox({ open, onClose, src, alt, caption, closeLabel, className }: LightboxProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // The latest onClose without re-running the effect: an inline handler changes on every render of
  // the parent, and the effect would close, refocus and reopen the dialog each time.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const back = document.activeElement as HTMLElement | null;
    if (!dialog.open) { if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', ''); }
    const cancel = (e: Event) => { e.preventDefault(); close.current(); };
    dialog.addEventListener('cancel', cancel);
    return () => {
      dialog.removeEventListener('cancel', cancel);
      if (dialog.open) { if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); }
      back?.focus?.({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <dialog ref={ref} className={cx('ds-lightbox', className)} aria-label={alt} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <CloseButton label={closeLabel} onClick={onClose} className="ds-lightbox__close" />
      <figure className="ds-lightbox__figure" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <img src={src} alt={alt} />
        {caption != null && <figcaption>{caption}</figcaption>}
      </figure>
    </dialog>,
    document.body,
  );
}

export interface ActionTile {
  id: string;
  title: ReactNode;
  /** The figures of the template ("420 kcal · 32 g"), a muted line under the title. */
  numbers?: ReactNode;
  icon?: IconLike;
  disabled?: boolean;
}

export interface ActionTilesProps {
  /** The group's name for screen readers ("Vorlagen"). */
  label: string;
  /** The tiles: id, title, and optional numbers, icon, disabled. */
  items: ActionTile[];
  /** Called with the tile's id on a tap. */
  onSelect: (id: string) => void;
  className?: string;
}

/** One-tap entries from templates (a usual meal, a usual booking): tiles that are buttons, not a
 *  choice; a tap runs `onSelect` at once (arrow keys never enter anything). No picture needed. */
export function ActionTiles({ label, items, onSelect, className }: ActionTilesProps) {
  return (
    <div className={cx('ds-actiontiles', className)} role="group" aria-label={label}>
      {items.map((it) => (
        <button key={it.id} type="button" className="ds-actiontile" disabled={it.disabled} data-value={it.id} onClick={() => onSelect(it.id)}>
          {it.icon != null && renderIcon(it.icon, 'ds-actiontile__icon')}
          <span className="ds-actiontile__title">{it.title}</span>
          {it.numbers != null && <span className="ds-actiontile__numbers">{it.numbers}</span>}
        </button>
      ))}
    </div>
  );
}

export interface PageLayoutProps {
  /** The main column. */
  main: ReactNode;
  /** The side column (facts, filters); leave it out when empty, the main then takes the width. */
  aside?: ReactNode;
  /** With variant detail: a third block (history, links, a preview), a column of its own on a very wide content. */
  extra?: ReactNode;
  /** The side column on the left (372) instead of the right. */
  start?: boolean;
  /** overview (default): main and a 360 side column; detail: the reading column at 72ch and a 360 to 520 facts column. */
  variant?: 'overview' | 'detail';
  className?: string;
}

/** An overview or a detail with facts: the main column and a side column (--ds-aside-w, 360) from
 *  the split breakpoint, one column below it (the side column under the main). Leave `aside` out
 *  when it has nothing: the main column then takes the whole width. `start`: the side column on
 *  the left (372; Omni today). `variant="detail"`: the reading column at its measure (72ch) and a
 *  wider facts column (360 to 520); `extra` (detail only) a third block: under the facts beside
 *  the main, and a column of its own on a very wide content (--ds-cq-detail-3, 27"): history,
 *  links, a preview. In a SplitView detail the detail's own width counts. */
export function PageLayout({ main, aside, extra, start, variant = 'overview', className }: PageLayoutProps) {
  return (
    <div className={cx('ds-layout', start && 'ds-layout--start', variant === 'detail' && 'ds-layout--detail', className)}>
      <div className="ds-layout__main">{main}</div>
      {aside != null && <aside className="ds-layout__aside">{aside}</aside>}
      {extra != null && variant === 'detail' && <div className="ds-layout__extra">{extra}</div>}
    </div>
  );
}

/** Where each block of `Stacks` goes: its column (1-based) and its top in px. */
export interface StackPlace { col: number; top: number; span: number }

/** Places blocks of the given heights in `columns` stacks: each block goes under the stack that
 *  ends highest so far (reading order stays left to right, top to bottom; no stack runs long while
 *  another is short). Pure, for tests and for apps that place blocks of their own. */
export function placeStacks(heights: readonly number[], columns: number, gap: number): StackPlace[] {
  const ends = Array.from({ length: Math.max(1, columns) }, () => 0);
  return heights.map((h) => {
    let col = 0;
    for (let i = 1; i < ends.length; i++) if (ends[i]! < ends[col]! - 1) col = i;
    // Whole pixels: grid lines take integers (a fraction drops the placement)
    const top = ends[col]!;
    const span = Math.max(1, Math.ceil(h));
    ends[col] = top + span + Math.round(gap);
    return { col: col + 1, top, span };
  });
}

export interface StacksProps {
  /** The blocks (a section: head and its box), each kept whole. */
  children: ReactNode;
  className?: string;
  /** Names the columns as a group for screen readers. */
  label?: string;
}

/** Columns of boxes balanced by height: as many columns as keep `--ds-cols-min` (420), each
 *  child (a section: head and its box) stays whole and goes under the column that ends highest,
 *  so all columns start level at the top and end close together. Instead of `.ds-cols--flow`
 *  (CSS columns split a box at the column break and start the next column lower). One column on
 *  a phone, a tablet and a narrow content: then the children simply stack. The children keep
 *  their DOM place (no remount when the columns change): the placement is grid lines. */
export function Stacks({ children, className, label }: StacksProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<StackPlace[] | null>(null);
  const count = Children.toArray(children).length;
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let frame = 0;
    const measure = () => {
      const cs = getComputedStyle(box);
      const min = parseFloat(cs.getPropertyValue('--ds-cols-min')) || 1;
      const gap = parseFloat(cs.columnGap) || 0;
      const columns = Math.max(1, Math.floor((box.clientWidth + gap) / (min + gap)));
      if (box.style.getPropertyValue('--ds-stacks') !== String(columns)) box.style.setProperty('--ds-stacks', String(columns));
      // One column (a phone, a tablet): nothing to balance, the children are not measured.
      let next: StackPlace[] | null = null;
      if (columns >= 2) {
        const rowGap = parseFloat(cs.getPropertyValue('--ds-group-gap')) || 0;
        next = placeStacks(([...box.children] as HTMLElement[]).map((k) => k.getBoundingClientRect().height), columns, rowGap);
      }
      setPlace((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); });
    ro.observe(box);
    for (const k of box.children) ro.observe(k);
    // Placed before the first paint (no jump from one column to the balanced ones)
    measure();
    return () => { ro.disconnect(); cancelAnimationFrame(frame); };
  }, [count]);
  return (
    <div ref={ref} className={cx('ds-cols', 'ds-stacks', className)} data-placed={place ? '' : undefined} aria-label={label} role={label ? 'group' : undefined}>
      {Children.toArray(children).map((child, i) => {
        const p = place?.[i];
        return <div key={isValidElement(child) && child.key != null ? child.key : i} className="ds-stacks__item" style={p ? ({ '--ds-stack-col': p.col, '--ds-stack-top': p.top + 1, '--ds-stack-span': p.span } as Vars) : undefined}>{child}</div>;
      })}
    </div>
  );
}

// ================================================================ Settings

export interface SettingsPageProps {
  /** The SettingsGroups, in the order person, general, the app's own, connections, pages below. */
  children: ReactNode;
  /** Names the column as a group for screen readers. */
  label?: string;
  className?: string;
}

/** The app's settings on one page (/settings), as iOS does: groups of rows under section heads,
 *  one column at the reading measure. Groups in this order: the person (photo, name, account),
 *  general (language, appearance), the app's own switches and choices, connections, pages below.
 *  The profile menu keeps at most two quick switches and one entry to this page.
 *
 *  It marks its shell (`data-ds-page="form"`), so head and column
 *  stand together in the middle of a wide screen, as `.ds-page--form` does for a form page. */
export function SettingsPage({ children, label, className }: SettingsPageProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => markAncestor(ref.current, '.app-shell', 'data-ds-page', 'form'), []);
  return <div ref={ref} className={cx('ds-settings', className)} role={label ? 'group' : undefined} aria-label={label}>{children}</div>;
}

export interface SettingsGroupProps {
  /** The section head's words; without it the rows stand under the previous group. */
  title?: ReactNode;
  /** A muted note under the box (what the settings change). */
  foot?: ReactNode;
  /** The SettingRows (or LookPicker, Row). */
  children: ReactNode;
  /** The head's id; with `title` it names the section. */
  id?: string;
  className?: string;
}

/** One group of settings: a section head over its rows, an optional note under the box. */
export function SettingsGroup({ title, foot, children, id, className }: SettingsGroupProps) {
  return (
    <section className={cx('ds-settings__group', className)} aria-labelledby={title != null && id ? id : undefined}>
      {title != null && <SectionHead title={title} id={id} />}
      <Group>{children}</Group>
      {foot != null && <p className="ds-settings__foot">{foot}</p>}
    </section>
  );
}

interface SettingRowBase {
  /** The setting's name, the row's title. */
  label: ReactNode;
  /** A muted sentence under the label (what the setting does); it wraps, never cut (F151). */
  hint?: ReactNode;
  /** An icon chip before the label. */
  icon?: IconLike;
}
export type SettingRowProps = SettingRowBase & (
  /** A switch: the whole row toggles it. */
  | {
    /** The row's control: switch, segment, choice (a list sheet) or link. */
    kind: 'switch';
    /** kind switch: on or off. */
    checked: boolean;
    /** Called with the new state (switch), the chosen value (segment, choice). */
    onChange: (checked: boolean) => void;
  }
  /** Two or three short values side by side (Sprache: Auto, DE, EN). */
  | {
    kind: 'segment';
    /** The chosen value (segment, choice); with kind link the words at the end. */
    value: string;
    /** The values to choose from (segment: two or three short ones; choice: a list sheet's). */
    options: Array<{ value: string; label: ReactNode }>;
    onChange: (value: string) => void;
    /** kind segment: the segment's name for screen readers. */
    segmentLabel: string;
  }
  /** One of more values: the value at the end, a list sheet to pick from. */
  | {
    kind: 'choice';
    value: string;
    options: ListOption[];
    onChange: (value: string) => void;
    /** kind choice: the list sheet's close button name ("Schliessen"). */
    closeLabel: string;
  }
  /** A page below (a connection, a sub-page) or elsewhere: the value at the end and a chevron. */
  | {
    kind: 'link';
    value?: ReactNode;
    /** kind link: the page's URL. */
    href?: string;
    /** kind link: called on a press (instead of or with `href`). */
    onClick?: () => void;
    /** kind link: the app router's link component (Row `link`). */
    link?: RowProps['link'];
    /** kind link: opens in a new tab with an arrow instead of the chevron. */
    external?: boolean;
  }
);

/** One setting as a row of a SettingsGroup. */
export function SettingRow(props: SettingRowProps) {
  const [open, setOpen] = useState(false);
  const lead = props.icon != null ? <IconChip icon={props.icon} /> : undefined;
  switch (props.kind) {
    case 'switch':
      return <Row title={props.label} subtitle={props.hint} subtitleWrap lead={lead} wrap toggle={{ checked: props.checked, onChange: props.onChange }} />;
    case 'segment':
      return <Row title={props.label} subtitle={props.hint} subtitleWrap lead={lead} wrap className="ds-setting--segment" end={<Segment inline label={props.segmentLabel} value={props.value} options={props.options} onChange={props.onChange} />} />;
    case 'choice': {
      const shown = props.options.find((o) => o.value === props.value)?.label ?? props.value;
      // The sheet sits in the row's slot (inside its list item, not between the items)
      const sheet = <ListSheet open={open} onClose={() => setOpen(false)} title={props.label} closeLabel={props.closeLabel} options={props.options} value={props.value} onChange={(v) => props.onChange(String(v))} />;
      return <Row title={props.label} subtitle={props.hint} subtitleWrap lead={lead} wrap value={shown} chevron onClick={() => setOpen(true)} after={open ? sheet : undefined} />;
    }
    default:
      return <Row title={props.label} subtitle={props.hint} subtitleWrap lead={lead} wrap value={props.value} chevron={props.href != null || props.onClick != null} external={props.external} href={props.href} onClick={props.onClick} link={props.external ? undefined : props.link} />;
  }
}

/** Writes `attr` on the closest `selector` above `el` while mounted (structure as an attribute:
 *  a :has() on the shell restyles the whole document on every change below it). */
export function markAncestor(el: Element | null, selector: string, attr: string, value = ''): (() => void) | undefined {
  const host = el?.parentElement?.closest(selector);
  if (!host) return undefined;
  host.setAttribute(attr, value);
  return () => host.removeAttribute(attr);
}
