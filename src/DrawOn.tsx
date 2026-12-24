import { type PointerEvent, useState } from "react";
import { ArrowDots, CircleDots, PencilDots } from "./dots";
import { type Mark, type Size, type Spot, closeUp, isDrawn } from "./lib/marks";
import { Marks } from "./Marks";
import "./styles/draw.css";

export type Shape = Mark["shape"];

interface Picture {
  picture: string;
  size: Size;
  marks: Mark[];
}

/** The picture in the small note box. A click opens it large, to draw on. */
export function SmallPicture({ picture, size, marks, box, onOpen }: Picture & { box: Size; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="small-picture"
      aria-label="Draw on the picture"
      style={{ width: box[0] }}
      // Keeps the caret where you're typing.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onOpen}
    >
      <span className="placed" style={closeUp(marks, size, box)}>
        <img src={picture} alt="The window when you pressed the shortcut" />
        <Marks marks={marks} size={size} />
      </span>
      <span className="chip">
        <PencilDots />
        <span className="caps">Draw</span>
      </span>
    </button>
  );
}

/** The picture, large: drag on it to draw. */
export function Canvas({ picture, size, marks, shape, onDrawn }: Picture & { shape: Shape; onDrawn: (mark: Mark) => void }) {
  const [draft, setDraft] = useState<Mark | null>(null);

  function spot(event: PointerEvent<HTMLDivElement>): Spot {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const part = (at: number, side: number) => Math.min(1, Math.max(0, at / side));
    return [part(event.clientX - left, width), part(event.clientY - top, height)];
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!draft) return;
    const { width, height } = event.currentTarget.getBoundingClientRect();
    const drawn = { ...draft, to: spot(event) };
    setDraft(null);
    if (isDrawn(drawn, [width, height])) onDrawn(drawn);
  }

  return (
    <div className="stage">
      <div
        className="canvas"
        data-testid="canvas"
        style={{ aspectRatio: `${size[0]} / ${size[1]}` }}
        // Keeps the caret where you're typing.
        onMouseDown={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          // Goes on when the pointer leaves the picture.
          event.currentTarget.setPointerCapture(event.pointerId);
          const at = spot(event);
          setDraft({ shape, from: at, to: at });
        }}
        onPointerMove={(event) => draft && setDraft({ ...draft, to: spot(event) })}
        onPointerUp={finish}
        onPointerCancel={() => setDraft(null)}
      >
        {/* Sync, so that it shows together with the rest. */}
        <img src={picture} alt="The window when you pressed the shortcut" draggable={false} decoding="sync" />
        <Marks marks={draft ? [...marks, draft] : marks} size={size} />
      </div>
    </div>
  );
}

const SHAPES = [
  { shape: "circle", name: "Circle", Dots: CircleDots },
  { shape: "arrow", name: "Arrow", Dots: ArrowDots },
] as const;

export function Tools({ shape, onShape }: { shape: Shape; onShape: (shape: Shape) => void }) {
  return (
    <div className="tools">
      {SHAPES.map((tool) => (
        <button
          type="button"
          key={tool.shape}
          aria-pressed={tool.shape === shape}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onShape(tool.shape)}
        >
          <tool.Dots /> {tool.name}
        </button>
      ))}
    </div>
  );
}
