const MAX_HEIGHT = 80;
const REFRESH_HEIGHT = 48;
const RESISTANCE = 0.5;
// Shorter moves are a settling finger and say nothing about direction.
const SLOP = 6;

/**
 * Adds pull to refresh to `area`. The indicator sits above the area and grows
 * as the finger moves, so the content follows it down.
 * @param {object} options
 * @param {HTMLElement} options.area Receives the touch events
 * @param {HTMLElement} options.indicator Its first child is the spinning icon
 * @param {(target: Element) => Element | null} options.getScroller Pane that
 * the touch would scroll; a pull starts only while that pane is at its top
 * @param {(scroller: Element) => Promise<void>} options.onRefresh Gets the
 * pane that was pulled
 * @returns {{ reset: () => void }}
 */
export function pullToRefresh({ area, getScroller, indicator, onRefresh }) {
  const icon = indicator.firstElementChild;
  let height = 0;
  let pulling = false;
  let refresh;
  let scroller;
  let start;

  area.addEventListener('touchstart', (event) => {
    if (refresh) return;
    reset();
    if (event.touches.length !== 1) return;
    scroller = getScroller(event.target);
    if (!scroller || scroller.scrollTop > 0) return;
    const [{ clientX: x, clientY: y }] = event.touches;
    start = { x, y };
    // A render can remove the touched row mid-pull. Its later events then no
    // longer reach `area`, so the rest of the touch is watched on the row.
    event.target.addEventListener('touchmove', handleMove, { passive: false });
    event.target.addEventListener('touchend', handleEnd);
    event.target.addEventListener('touchcancel', handleEnd);
  });

  // Browsers decide before a touch starts whether its moves can be cancelled.
  // A standing listener that is not passive keeps that possible for the rows.
  area.addEventListener('touchmove', () => {}, { passive: false });

  return { reset };

  function handleMove(event) {
    if (!start) return;
    if (event.touches.length !== 1) {
      reset();
      return;
    }
    const [{ clientX, clientY }] = event.touches;
    const x = clientX - start.x;
    const y = clientY - start.y;
    if (!pulling) {
      if (Math.max(Math.abs(x), Math.abs(y)) < SLOP) return;
      // The first real movement decides between a pull and a normal scroll.
      if (!event.cancelable || y <= Math.abs(x)) {
        start = undefined;
        return;
      }
      pulling = true;
      indicator.classList.add('g-pl');
    }
    if (event.cancelable) event.preventDefault();
    setHeight(Math.max(0, Math.min(MAX_HEIGHT, y * RESISTANCE)));
  }

  function handleEnd(event) {
    event.currentTarget.removeEventListener('touchmove', handleMove);
    event.currentTarget.removeEventListener('touchend', handleEnd);
    event.currentTarget.removeEventListener('touchcancel', handleEnd);
    if (refresh) return;
    if (pulling && event.type === 'touchend' && height >= REFRESH_HEIGHT) run();
    else reset();
  }

  async function run() {
    const current = {};
    refresh = current;
    start = undefined;
    pulling = false;
    indicator.classList.remove('g-pl');
    setHeight(REFRESH_HEIGHT);
    icon.style.transform = '';
    icon.classList.add('g-spin');
    try {
      await onRefresh(scroller);
    } finally {
      if (refresh === current) reset();
    }
  }

  function reset() {
    refresh = undefined;
    start = undefined;
    pulling = false;
    indicator.classList.remove('g-pl');
    icon.classList.remove('g-spin');
    setHeight(0);
  }

  function setHeight(value) {
    height = value;
    // Full size at the refresh point, and still growing on a longer pull.
    const progress = value / REFRESH_HEIGHT;
    indicator.style.height = `${value}px`;
    icon.style.opacity = String(Math.min(1, progress));
    icon.style.transform = `rotate(${Math.round(progress * 270)}deg) scale(${progress.toFixed(2)})`;
  }
}
