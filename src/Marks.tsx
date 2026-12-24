import { type Mark, type Size, pathOf, widths } from "./lib/marks";

/** What you drew, over a picture of this size. A dark edge keeps the yellow clear on any picture. */
export function Marks({ marks, size }: { marks: Mark[]; size: Size }) {
  const { line, edge } = widths(size);
  return (
    <svg className="marks" viewBox={`0 0 ${size[0]} ${size[1]}`} preserveAspectRatio="none" aria-hidden="true">
      {marks.map((mark, index) => {
        const path = pathOf(mark, size);
        return (
          <g key={index}>
            <path d={path} strokeWidth={edge} className="edge" />
            <path d={path} strokeWidth={line} />
          </g>
        );
      })}
    </svg>
  );
}
