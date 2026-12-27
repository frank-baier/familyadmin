// Choosing and dropping files (app-foundation registry module `design`): FileButton, useFileDrop
// and DropHint. They hand over the files and say which ones do not fit; reading, uploading and
// showing progress stay in the app. A file of its own: only pages that take files load it.
// Registry-owned: do not edit in an application; `frontend-registry check` fails on any change.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconChip, type ButtonVariant, type IconLike } from './Design';
import { toast } from './toast';

/** Why a file was not taken: its type is not in `accept`, only one file is allowed, or it is a folder. */
export type FileRejectReason = 'type' | 'count' | 'folder';
export interface FileRejection { file: File; reason: FileRejectReason }

/** The words of the default message about files that were not taken. */
export interface FileText {
  /** The files have another type than `accept`; `names` as one string, `accept` readable ("PDF, JPG"). */
  type: (names: string, accept: string) => string;
  /** More than one file where one is allowed; the first was taken. */
  count: string;
  folder: (names: string) => string;
}

export const FILE_TEXT_DE: FileText = {
  type: (names, accept) => `${names} passt hier nicht. Erlaubt: ${accept}.`,
  count: 'Hier geht nur eine Datei. Die erste ist übernommen.',
  folder: (names) => `${names} ist ein Ordner. Wähle die Dateien darin.`,
};

// What a browser leaves empty or names differently per system (Windows calls a CSV an Excel file)
const TYPE_OF: Record<string, string> = {
  csv: 'text/csv', pdf: 'application/pdf', json: 'application/json', txt: 'text/plain', xml: 'text/xml',
  heic: 'image/heic', heif: 'image/heif', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
};
const parts = (accept: string) => accept.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean);
const extension = (name: string) => /\.([^.]+)$/.exec(name.toLowerCase())?.[1] ?? '';

/** Whether a file fits an `accept` list (".csv", "application/pdf", "image/*"), by its type or,
 *  where the system gives none or another one, by its extension. The file dialog lets people pick
 *  other files too, and a drop knows no `accept`. */
export function fileAccepted(file: Pick<File, 'name' | 'type'>, accept?: string): boolean {
  const list = accept ? parts(accept) : [];
  if (!list.length) return true;
  const ext = extension(file.name);
  const types = [file.type.toLowerCase(), TYPE_OF[ext] ?? ''].filter(Boolean);
  return list.some((p) => {
    if (p === '*/*' || p === '*') return true;
    if (p.startsWith('.')) return file.name.toLowerCase().endsWith(p);
    return types.some((type) => (p.endsWith('/*') ? type.startsWith(p.slice(0, -1)) : type === p));
  });
}

const KINDS: Record<string, string> = { 'image/*': 'Bilder', 'video/*': 'Videos', 'audio/*': 'Audio', 'text/*': 'Text', 'image/jpeg': 'JPG', 'image/svg+xml': 'SVG', 'text/plain': 'TXT' };
/** ".pdf,image/*" as a person reads it: "PDF, Bilder". */
const readable = (accept: string) => [...new Set(parts(accept).map((p) => KINDS[p] ?? p.replace(/^\.|^.*\//, '').toUpperCase()))].join(', ');

function tellRejected(rejected: readonly FileRejection[], accept: string, text: FileText): void {
  const names = (reason: FileRejectReason) => {
    const all = rejected.filter((r) => r.reason === reason).map((r) => `«${r.file.name}»`);
    return all.length > 2 ? `${all.slice(0, 2).join(', ')} +${all.length - 2}` : all.join(', ');
  };
  const lines = [names('type') && text.type(names('type'), readable(accept)), names('folder') && text.folder(names('folder')), names('count') && text.count].filter(Boolean) as string[];
  if (lines.length) toast(lines[0]!, { tone: 'error', detail: lines.slice(1).join(' ') || undefined });
}

export interface FileRules {
  /** The types taken, as in the HTML attribute: ".csv,application/pdf,image/*". Without it every type. */
  accept?: string;
  /** Several files at once. Without it the first is taken and the rest reported. */
  multiple?: boolean;
  /** Files that were not taken, with the reason. Default: an error toast names them (needs `Toasts`). */
  onReject?: (rejected: FileRejection[]) => void;
  /** The words of that toast; the rest stays German. */
  text?: Partial<FileText>;
}

/** Sorts what came in and tells both sides. */
function take(files: readonly File[], folders: ReadonlySet<File>, onFiles: (files: File[]) => void, { accept = '', multiple, onReject, text }: FileRules): void {
  const good: File[] = [];
  const rejected: FileRejection[] = [];
  for (const file of files) {
    if (folders.has(file)) rejected.push({ file, reason: 'folder' });
    else if (!fileAccepted(file, accept)) rejected.push({ file, reason: 'type' });
    else if (!multiple && good.length) rejected.push({ file, reason: 'count' });
    else good.push(file);
  }
  if (rejected.length) { if (onReject) onReject(rejected); else tellRejected(rejected, accept, { ...FILE_TEXT_DE, ...text }); }
  if (good.length) onFiles(good);
}

export interface FileButtonProps extends FileRules, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'type' | 'onClick'> {
  /** Called with the chosen files that fit; never with an empty list. */
  onFiles: (files: File[]) => void;
  /** The words: what is added ("Beleg hinzufügen"). */
  children: ReactNode;
  /** As for `Button` (default secondary). */
  variant?: ButtonVariant;
  /** `compact`: the field height; `small`: a row's end or a section head. */
  size?: 'compact' | 'small';
  /** As wide as its box (a phone's single main action). */
  block?: boolean;
  /** The icon before the words (default a plus). */
  icon?: IconLike;
  /** While the files are read or sent: a spinner, no second choice. */
  busy?: boolean;
  /** Opens the camera on a phone: `environment` (back) or `user` (front). */
  capture?: 'environment' | 'user';
}

/** A button that opens the file dialog and hands over the files that fit. The same file can be
 *  chosen again (after an edit, after an error). */
export function FileButton({ onFiles, accept, multiple, onReject, text, capture, icon = 'plus', children, ...button }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button icon={icon} {...button} onClick={() => input.current?.click()}>{children}</Button>
      <input ref={input} type="file" hidden tabIndex={-1} accept={accept} multiple={multiple} capture={capture} onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = ''; // else the same file again is no change and nothing happens
        take(files, new Set(), onFiles, { accept, multiple, onReject, text });
      }} />
    </>
  );
}

export interface UseFileDropOptions extends FileRules {
  /** Takes no files now (an upload runs); a dropped file still never replaces the page. */
  disabled?: boolean;
}

/**
 * Files dropped anywhere in the window. `over` is true while files are dragged over it: show
 * `DropHint` then. It follows the element under the pointer, so it does not flicker over children.
 * One per page; text and images dragged inside the page are left alone.
 *
 *   const { over } = useFileDrop(addFiles, { accept: '.pdf,image/*', multiple: true });
 *   <DropHint show={over} title="Dokumente hier ablegen" />
 */
export function useFileDrop(onFiles: (files: File[]) => void, options: UseFileDropOptions = {}): { over: boolean } {
  const [over, setOver] = useState(false);
  const latest = useRef({ onFiles, options });
  latest.current = { onFiles, options };
  const disabled = Boolean(options.disabled);
  useEffect(() => {
    // The element entered last. The browser sends the next element's dragenter before the old
    // one's dragleave: only a leave from the last entered one leaves the window. (A counter goes
    // wrong when an element disappears during the drag; relatedTarget is empty in Safari.)
    let last: EventTarget | null = null;
    const files = (e: DragEvent) => e.dataTransfer != null && Array.from(e.dataTransfer.types).includes('Files');
    const end = () => { last = null; setOver(false); };
    const enter = (e: DragEvent) => { if (!files(e)) return; e.preventDefault(); last = e.target; if (!disabled) setOver(true); };
    const move = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
    };
    const leave = (e: DragEvent) => { if (e.target === last) end(); };
    const drop = (e: DragEvent) => {
      end();
      if (!files(e) || !e.dataTransfer) return;
      const taken = e.defaultPrevented; // a drop area inside the page took them
      e.preventDefault();
      if (disabled || taken) return;
      const folders = new Set<File>();
      for (const item of Array.from(e.dataTransfer.items)) {
        const file = item.kind === 'file' && item.webkitGetAsEntry?.()?.isDirectory ? item.getAsFile() : null;
        if (file) folders.add(file);
      }
      const dropped = Array.from(e.dataTransfer.files);
      // A folder comes as a File of its name without a type; getAsFile gives another object for it
      const names = new Set([...folders].map((f) => f.name));
      take(dropped, new Set(dropped.filter((f) => f.type === '' && names.has(f.name))), latest.current.onFiles, latest.current.options);
    };
    // No pointer events come during a drag: one means it is over, however it ended
    const idle = () => { if (last) end(); };
    addEventListener('dragenter', enter);
    addEventListener('dragover', move);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    addEventListener('pointermove', idle);
    return () => {
      removeEventListener('dragenter', enter);
      removeEventListener('dragover', move);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
      removeEventListener('pointermove', idle);
      setOver(false);
    };
  }, [disabled]);
  return { over };
}

export interface DropHintProps {
  /** `over` of `useFileDrop`. */
  show: boolean;
  /** What to do ("Dokumente hier ablegen"). */
  title: ReactNode;
  /** A line under it: what fits, what happens then ("PDF und Fotos, Paper liest sie"). */
  text?: ReactNode;
  /** The icon (default an upload arrow). */
  icon?: IconLike;
}

/** The surface over the window while files are dragged over it, above open sheets too. It takes no
 *  pointer events, so the drag never enters or leaves because of it. */
export function DropHint({ show, title, text, icon = 'upload' }: DropHintProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The top layer (a popover), else an open modal sheet would lie over it
    const el = ref.current;
    if (!show || !el || typeof el.showPopover !== 'function') return;
    el.setAttribute('popover', 'manual');
    el.showPopover();
  }, [show]);
  if (!show) return null;
  // In the body: a page's own layout rules (gaps between blocks) do not reach it
  return createPortal((
    <div ref={ref} className="ds-drophint" aria-hidden="true">
      <div className="ds-drophint__box">
        <IconChip icon={icon} color="accent" size="lg" />
        <p className="ds-drophint__title">{title}</p>
        {text != null && <p className="ds-drophint__text">{text}</p>}
      </div>
    </div>
  ), document.body);
}
