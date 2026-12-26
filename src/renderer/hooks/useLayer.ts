import { onBackButtonPress } from '@tauri-apps/api/app';
import { useEffect, useRef } from 'react';

import { OS } from '../../modules/os';

/**
 * What is open over the page, the last one on top: an anime, a dialog, the
 * player. Escape closes only that one, and on Android the Back button.
 */

const layers: (() => void)[] = [];
const closeTop = () => layers[layers.length - 1]?.();

// with nothing to close Android decides, and it leaves the app
let back: ReturnType<typeof onBackButtonPress> | undefined;
const listenToBack = () => {
  if (!OS.isAndroid || !!back === !!layers.length) return;
  if (back) back.then((listener) => listener.unregister());
  back = layers.length ? onBackButtonPress(closeTop) : undefined;
};

window.addEventListener('keydown', (event) => {
  // an open list of options closes itself
  const inList = (event.target as Element)?.localName === 'option';
  if (event.key !== 'Escape' || event.defaultPrevented || inList) return;
  closeTop();
});

let covering = 0;

/** @param covers nothing behind it can be used while it is open */
const useLayer = (open: boolean, close: () => void, covers = false) => {
  const latest = useRef(close);
  latest.current = close;

  useEffect(() => {
    if (!open) return undefined;
    const layer = () => latest.current();
    layers.push(layer);
    listenToBack();
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      listenToBack();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !covers) return undefined;
    const app = document.getElementById('root')!;
    const focused = document.activeElement as HTMLElement | null;
    covering += 1;
    app.inert = true;
    return () => {
      covering -= 1;
      if (covering) return;
      app.inert = false;
      focused?.focus({ preventScroll: true });
    };
  }, [open, covers]);
};

export default useLayer;
