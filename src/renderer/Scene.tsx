import './styles/Scene.css';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const SceneContext = createContext<(pictures: string) => void>(() => {});
export const SceneProvider = SceneContext.Provider;

/** puts the art of an anime behind the page: the first of these pictures that loads */
export const useScene = (...pictures: (string | null | undefined)[]) => {
  const setScene = useContext(SceneContext);
  const found = pictures.filter(Boolean).join('\n');
  useEffect(() => {
    if (found) setScene(found);
  }, [found]);
};

/**
 * A blur for the engine of the app on Linux (WebKit), which has no filters in
 * a canvas: the average of copies a pixel apart, along one side and the other.
 */
const soften = (context: CanvasRenderingContext2D) => {
  for (const [x, y] of [[1, 0], [0, 1], [1, 0], [0, 1]]) {
    const copy = context.canvas.cloneNode() as HTMLCanvasElement;
    copy.getContext('2d')?.drawImage(context.canvas, 0, 0);
    for (let i = -3; i <= 3; i += 1) {
      // each copy ends up weighing the same
      context.globalAlpha = 1 / (i + 4);
      context.drawImage(copy, x * i, y * i);
    }
  }
};

const Layer: React.FC<{ image: HTMLImageElement }> = ({ image }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { naturalWidth, naturalHeight } = image;
  const ratio = naturalWidth / naturalHeight;

  // the same picture out of focus: a tiny copy drawn large costs nothing while
  // scrolling, a live blur of the whole window does
  useLayoutEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    const { width, height } = context.canvas;
    // a bit larger than the canvas: the blur fades the edges of what it draws
    const scale = 1.15 * Math.max(width / naturalWidth, height / naturalHeight);
    const [w, h] = [naturalWidth * scale, naturalHeight * scale];
    const filters = 'filter' in context;
    context.filter = 'blur(2.5px)';
    context.drawImage(image, (width - w) / 2, (height - h) / 4, w, h);
    if (!filters) soften(context);
  }, []);

  return (
    <div
      className="layer"
      // banners are too short to fill the window and covers too narrow
      data-shape={ratio < 1 ? 'cover' : ratio > 2.6 ? 'banner' : undefined}
    >
      <canvas ref={canvasRef} width={96} height={54} />
      <img
        src={image.src}
        alt=""
        width={naturalWidth}
        height={naturalHeight}
        fetchpriority="high"
      />
    </div>
  );
};

/** the width of a phone, as in the styles */
const narrow = window.matchMedia('(width < 600px)');

/** the scene behind the app: sharp until something comes in front of it */
const Scene: React.FC<{
  /** without it the last one stays, out of focus */
  pictures?: string;
}> = ({ pictures }) => {
  // the one shown before stays under the new one while it fades in
  const [shown, setShown] = useState<
    { key: number; image: HTMLImageElement }[]
  >([]);

  const [phone, setPhone] = useState(narrow.matches);
  useEffect(() => {
    const change = () => setPhone(narrow.matches);
    narrow.addEventListener('change', change);
    return () => narrow.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    if (!pictures) return undefined;
    let alive = true;
    const load = ([src, ...others]: string[]) => {
      if (!src || !alive) return;
      const image = new Image();
      image.onerror = () => load(others);
      image.onload = () => {
        if (!alive) return;
        // YouTube's picture for a video without one: grey and tiny
        if (image.naturalWidth < 200) {
          load(others);
          return;
        }
        setShown((last) =>
          last[last.length - 1]?.image.src === image.src
            ? last
            : [
                ...last.slice(-1),
                { key: (last[last.length - 1]?.key ?? 0) + 1, image },
              ],
        );
      };
      image.src = src;
    };
    // the wide ones first; on a phone, the cover
    const list = pictures.split('\n');
    load(phone ? list.reverse() : list);
    return () => {
      alive = false;
    };
  }, [pictures, phone]);

  return (
    <div
      className="scene"
      data-far={pictures ? undefined : ''}
      aria-hidden="true"
    >
      {shown.map(({ key, image }) => (
        <Layer key={key} image={image} />
      ))}
    </div>
  );
};

export default Scene;
