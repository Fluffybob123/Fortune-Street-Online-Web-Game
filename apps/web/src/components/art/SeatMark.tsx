import { getSeatDefinition } from "@fortune-avenue/shared";

type SeatMarkProps = {
  seat: number;
  size?: number | string;
  className?: string;
  title?: string;
};

/** Draws the seat colour and its matching symbol, so colour is never the only cue. */
export function SeatMark({ seat, size = 24, className, title }: SeatMarkProps) {
  const def = getSeatDefinition(seat);
  const ink = def.ink;
  const label = title ?? `${def.label} seat · ${def.symbol}`;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      role={title === "" ? "presentation" : "img"}
      aria-label={title === "" ? undefined : label}
      aria-hidden={title === "" ? true : undefined}
    >
      {title === "" ? null : <title>{label}</title>}
      <circle cx="12" cy="12" r="10.6" fill={def.color} stroke="#2b2523" strokeWidth="1.8" />
      {def.symbol === "circle" ? <circle cx="12" cy="12" r="4.6" fill={ink} /> : null}
      {def.symbol === "triangle" ? (
        <path d="M12 6.3 L17.5 16.1 H6.5 Z" fill={ink} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
      ) : null}
      {def.symbol === "diamond" ? (
        <path d="M12 6.1 L17.7 12 L12 17.9 L6.3 12 Z" fill={ink} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
      ) : null}
      {def.symbol === "star" ? (
        <path
          d="M12 5.6 L14.2 9.8 L18.8 10.2 L15.2 13.5 L16.2 18.3 L12 15.8 L7.8 18.3 L8.8 13.5 L5.2 10.2 L9.8 9.8 Z"
          fill={ink}
          stroke={ink}
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}
