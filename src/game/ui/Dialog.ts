import '../../dialog.css';

// WebViews without native modal dialogs need a separate layer for each nested
// window (settings → erase, revival → waiting for the VK player).
interface Layer {
  dialog: HTMLDialogElement;
  shade: HTMLElement;
  anchor: Comment;
  previous: HTMLElement | null;
}

const layers: Layer[] = [];
const topLayer = () => layers[layers.length - 1];
let previousAria: string | null = null;

function controls(dialog: HTMLDialogElement) {
  return Array.from(
    dialog.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]'),
  ).filter(
    (node) =>
      node.tabIndex >= 0 &&
      !node.matches(':disabled') &&
      node.getClientRects().length &&
      getComputedStyle(node).visibility !== 'hidden',
  );
}

function focusFirst(dialog: HTMLDialogElement) {
  (controls(dialog)[0] ?? dialog).focus({ preventScroll: true });
}

function onKey(event: KeyboardEvent) {
  const top = topLayer();
  if (!top || (event.key !== 'Escape' && event.key !== 'Tab')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const { dialog } = top;
  if (event.key === 'Escape') {
    if (!event.repeat && dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) {
      closeDialog(dialog);
    }
    return;
  }
  const items = controls(dialog);
  const current = items.indexOf(document.activeElement as HTMLElement);
  const next = event.shiftKey ? (current <= 0 ? items.length - 1 : current - 1) : current + 1;
  (items[next] ?? items[0] ?? dialog).focus();
}

// Before the game's capture listener, which suppresses keys while VK plays an ad.
if (typeof window !== 'undefined') window.addEventListener?.('keydown', onKey, true);

function onFocus(event: FocusEvent) {
  const top = topLayer();
  if (top && !top.dialog.contains(event.target as Node)) focusFirst(top.dialog);
}

export function isDialogOpen(dialog: HTMLDialogElement) {
  return dialog.open === true || layers.some((layer) => layer.dialog === dialog);
}

export function openDialog(dialog: HTMLDialogElement) {
  if (isDialogOpen(dialog)) return;
  if (
    typeof HTMLDialogElement !== 'undefined' &&
    typeof dialog.showModal === 'function' &&
    typeof dialog.close === 'function'
  ) {
    dialog.showModal();
    return;
  }
  const previous = document.activeElement as HTMLElement | null;
  const anchor = document.createComment('dialog');
  const shade = document.createElement('div');
  const below = topLayer();
  shade.className = 'dialog-shade';
  dialog.before(anchor);
  shade.append(dialog);
  document.body.append(shade);
  layers.push({ dialog, shade, anchor, previous });
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('open', '');
  dialog.tabIndex = -1;
  dialog.scrollTop = 0;
  focusFirst(dialog);
  if (below) below.shade.setAttribute('aria-hidden', 'true');
  else {
    const app = document.getElementById('app')!;
    previousAria = app.getAttribute('aria-hidden');
    // The VK pause handler owns app.inert. Changing it here would stall ad checks.
    app.setAttribute('aria-hidden', 'true');
    document.addEventListener('focusin', onFocus);
  }
}

export function closeDialog(dialog: HTMLDialogElement) {
  const index = layers.findIndex((layer) => layer.dialog === dialog);
  if (index < 0) {
    if (dialog.open) dialog.close();
    return;
  }
  const [closed] = layers.splice(index, 1);
  dialog.removeAttribute('open');
  closed.anchor.replaceWith(dialog);
  closed.shade.remove();
  const top = topLayer();
  if (!top) {
    document.removeEventListener('focusin', onFocus);
    const app = document.getElementById('app')!;
    if (previousAria === null) app.removeAttribute('aria-hidden');
    else app.setAttribute('aria-hidden', previousAria);
  } else top.shade.removeAttribute('aria-hidden');
  // A scene shutdown can dismiss the parent before its child.
  if (layers[index]) layers[index].previous = closed.previous;
  else if (closed.previous?.isConnected && (!top || top.dialog.contains(closed.previous))) {
    closed.previous.focus({ preventScroll: true });
  } else if (top) focusFirst(top.dialog);
  dialog.dispatchEvent(new Event('close'));
}
