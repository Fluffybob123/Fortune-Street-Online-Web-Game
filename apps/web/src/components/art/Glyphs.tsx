import type { ReactNode } from "react";
import type { BoardTile, Suit } from "@fortune-avenue/shared";

// Colour helpers live beside the glyph components that use them.
// eslint-disable-next-line react-refresh/only-export-components
export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(43, 37, 35, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// eslint-disable-next-line react-refresh/only-export-components
export function suitToneColor(suit: Suit, light = false): string {
  if (light) return "#fffaf0";
  return suit === "heart" || suit === "diamond" ? "#b23a3a" : "#2b2523";
}

type SuitIconProps = {
  suit: Suit;
  className?: string;
  color?: string;
  title?: string;
};

export function SuitIcon({ suit, className, color, title }: SuitIconProps) {
  const fill = color ?? suitToneColor(suit);
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{ display: "block" }}
    >
      {title ? <title>{title}</title> : null}
      {suit === "heart" ? (
        <path
          d="M12 20.4 C8.6 17.6 3.6 14.1 3.6 9.3 C3.6 6.4 5.8 4.3 8.4 4.3 C10.1 4.3 11.3 5.2 12 6.4 C12.7 5.2 13.9 4.3 15.6 4.3 C18.2 4.3 20.4 6.4 20.4 9.3 C20.4 14.1 15.4 17.6 12 20.4 Z"
          fill={fill}
        />
      ) : null}
      {suit === "spade" ? (
        <path
          d="M12 3.2 C9.3 7 4 10 4 13.7 C4 16.2 5.9 17.8 8 17.8 C9.6 17.8 10.8 17 11.4 16 C11.5 18 10.8 19.5 9.3 21 H14.7 C13.2 19.5 12.5 18 12.6 16 C13.2 17 14.4 17.8 16 17.8 C18.1 17.8 20 16.2 20 13.7 C20 10 14.7 7 12 3.2 Z"
          fill={fill}
        />
      ) : null}
      {suit === "diamond" ? <path d="M12 3 L19 12 L12 21 L5 12 Z" fill={fill} /> : null}
      {suit === "club" ? (
        <g fill={fill}>
          <circle cx="12" cy="7.2" r="3.3" />
          <circle cx="8" cy="12.8" r="3.3" />
          <circle cx="16" cy="12.8" r="3.3" />
          <path d="M12 13 C11.7 16.4 10.6 18.8 9 21 H15 C13.4 18.8 12.3 16.4 12 13 Z" />
        </g>
      ) : null}
    </svg>
  );
}

type TileTypeIconProps = {
  tile: BoardTile;
  className?: string;
  accent?: string;
};

/** Original line-and-fill icons for every board tile type. */
export function TileTypeIcon({ tile, className, accent = "#d99a2b" }: TileTypeIconProps) {
  const stroke = "#2b2523";
  const common = {
    stroke,
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (tile.type === "suit") {
    return (
      <SuitIcon
        suit={tile.suit ?? "spade"}
        color={suitToneColor(tile.suit ?? "spade")}
        className={className}
      />
    );
  }

  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" style={{ display: "block" }}>
      {tile.type === "bank" ? (
        <g {...common}>
          <path d="M4.5 12.5 L16 4.5 L27.5 12.5 Z" fill="#f8df9a" />
          <rect x="6.5" y="12.5" width="19" height="2.6" fill="#fffaf0" />
          <rect x="8" y="15.4" width="3.4" height="8.4" fill="#fffaf0" />
          <rect x="14.3" y="15.4" width="3.4" height="8.4" fill="#fffaf0" />
          <rect x="20.6" y="15.4" width="3.4" height="8.4" fill="#fffaf0" />
          <rect x="5.5" y="24" width="21" height="3.4" rx="1" fill="#e9b94e" />
          <circle cx="16" cy="9.4" r="1.7" fill={accent} />
        </g>
      ) : null}

      {tile.type === "shop" ? (
        <g {...common}>
          <path d="M6 13.5 L8.4 5.5 H23.6 L26 13.5 Z" fill={accent} />
          <path d="M11.4 5.5 L10.4 13.5 M16 5.5 V13.5 M20.6 5.5 L21.6 13.5" fill="none" stroke="#fffaf0" strokeWidth="1.7" />
          <path d="M7.2 13.5 H24.8 V26 H7.2 Z" fill="#fffaf0" />
          <rect x="14" y="19" width="4.8" height="7" fill={accent} />
          <rect x="9.4" y="16.7" width="3.2" height="3.8" fill="#fbe3a0" />
          <rect x="19.4" y="16.7" width="3.2" height="3.8" fill="#fbe3a0" />
        </g>
      ) : null}

      {tile.type === "plot" ? (
        <g {...common}>
          <rect x="5.2" y="5.4" width="21.6" height="21.2" rx="3.5" fill="#f6ead2" strokeDasharray="2.4 2.2" />
          <path d="M8.5 20.8 L14.2 14.6 L18 18 L23.6 11.6" fill="none" stroke={accent} strokeWidth="2.2" />
          <path d="M16 7.6 V12.4 M13.6 10 H18.4" fill="none" strokeWidth="2" />
          <circle cx="23.4" cy="22.6" r="1.7" fill={accent} strokeWidth="1.1" />
        </g>
      ) : null}

      {tile.type === "venture" ? (
        <g {...common}>
          <g transform="rotate(-7 16 16)">
            <rect x="8.2" y="4.6" width="15.6" height="22.8" rx="3" fill="#fffaf0" />
            <path d="M16 9.5 L17.9 13.4 L22.1 13.9 L19 16.9 L19.8 21.1 L16 19 L12.2 21.1 L13 16.9 L9.9 13.9 L14.1 13.4 Z" fill="#e2a12f" />
            <circle cx="11.3" cy="7.6" r="1" fill="#b23a3a" stroke="none" />
            <circle cx="20.8" cy="24.5" r="1" fill="#1f5aa6" stroke="none" />
          </g>
        </g>
      ) : null}

      {tile.type === "broker" ? (
        <g {...common}>
          <rect x="4.5" y="5" width="23" height="22" rx="4" fill="#fffaf0" />
          <rect x="9" y="17.5" width="3.4" height="5.5" rx="0.8" fill="#2f7d4b" />
          <rect x="14.3" y="13.5" width="3.4" height="9.5" rx="0.8" fill="#1f5aa6" />
          <rect x="19.6" y="9.5" width="3.4" height="13.5" rx="0.8" fill="#d99a2b" />
          <path d="M8.5 12.2 L13.6 9.4 L17.6 11.1 L22.8 7.2" fill="none" strokeWidth="1.6" />
        </g>
      ) : null}

      {tile.type === "rest" ? (
        <g {...common}>
          <path d="M8.2 15.5 H21.8 V20.4 C21.8 24.1 18.9 26.3 15 26.3 C11.1 26.3 8.2 24.1 8.2 20.4 Z" fill="#fffaf0" />
          <path d="M21.8 16.6 C26.4 16.6 26.4 22 21.8 22" fill="none" />
          <ellipse cx="15" cy="27.3" rx="9.5" ry="2" fill="#f0d18a" />
          <path d="M11.8 11.3 C10.2 9 13.2 7.5 11.8 5 M15 11.3 C13.3 9 16.4 7.5 15 4.8 M18.2 11.3 C16.6 9 19.6 7.5 18.2 5" fill="none" strokeWidth="1.6" />
        </g>
      ) : null}

      {tile.type === "boon" ? (
        <g {...common}>
          <circle cx="16" cy="16" r="10.4" fill="#ffe6a3" />
          <path d="M16 9.5 V22.5 M12.2 13.4 C12.2 11.2 19.8 11.2 19.8 13.4 C19.8 15.6 12.2 15.4 12.2 17.8 C12.2 20.2 19.8 20.2 19.8 17.8" fill="none" strokeWidth="1.8" />
          <circle cx="24.2" cy="7.8" r="1.5" fill="#2f7d4b" strokeWidth="1.1" />
        </g>
      ) : null}

      {tile.type === "boom" ? (
        <g {...common}>
          <path d="M16 3.2 L19 10.4 L26.4 7.4 L23.4 14.8 L28.8 16 L23.4 17.2 L26.4 24.6 L19 21.6 L16 28.8 L13 21.6 L5.6 24.6 L8.6 17.2 L3.2 16 L8.6 14.8 L5.6 7.4 L13 10.4 Z" fill="#f3c67a" />
          <circle cx="16" cy="16" r="5.4" fill="#fffaf0" />
          <circle cx="16" cy="16" r="2.1" fill="#b23a3a" stroke="none" />
        </g>
      ) : null}

      {tile.type === "warp" ? (
        <g {...common}>
          <path d="M16 3.8 C23.5 3.8 28.2 10.8 26 17.6 C23.8 24.2 17.4 27.8 10.9 25.8 C5.6 24 3.6 18.8 5.8 14 C7.8 9.4 12.8 7.4 17.7 9.2 C21.5 10.8 22 15.6 19.2 17.8 C16.9 19.6 13.2 18.8 12.3 16.2" fill="none" stroke="#6d3fa0" strokeWidth="3.2" />
          <circle cx="24.7" cy="7.4" r="1.6" fill="#d99a2b" strokeWidth="1.2" />
          <circle cx="7.2" cy="24.6" r="1.2" fill="#0f766e" strokeWidth="1.2" />
        </g>
      ) : null}

      {tile.type === "arcade" ? (
        <g {...common}>
          <rect x="6.2" y="5.4" width="19.6" height="22.4" rx="3.4" fill="#8b3a84" />
          <rect x="9" y="8.2" width="14" height="9.2" rx="1.6" fill="#fff2c4" />
          <path d="M11 12.8 L13.4 10.6 L15.8 13 L18.2 10.8 L21 13.2" fill="none" stroke="#2b2523" strokeWidth="1.5" />
          <circle cx="20.6" cy="21.4" r="2.1" fill="#f6d88f" />
          <path d="M11.4 19.4 V23.4 M9.4 21.4 H13.4" fill="none" stroke="#fffaf0" strokeWidth="1.7" />
          <rect x="9.5" y="26.6" width="13" height="2" rx="1" fill="#2b2523" />
        </g>
      ) : null}
    </svg>
  );
}

type EmblemKind = "wave" | "roof" | "leaf" | "flower" | "sun" | "drop";

const EMBLEM_BY_COLOR: Record<string, { kind: EmblemKind; label: string }> = {
  "#1f5aa6": { kind: "wave", label: "Harbor waves" },
  "#b23a3a": { kind: "roof", label: "Brick rooftops" },
  "#2f7d4b": { kind: "leaf", label: "Garden leaf" },
  "#6d3fa0": { kind: "flower", label: "Plum blossom" },
  "#9a5b17": { kind: "sun", label: "Copper sun" },
  "#0f766e": { kind: "drop", label: "Lagoon drop" },
};

// eslint-disable-next-line react-refresh/only-export-components
export function districtEmblemLabel(color: string): string {
  return EMBLEM_BY_COLOR[color.toLowerCase()]?.label ?? "Market star";
}

function EmblemGlyph({ kind, color }: { kind: EmblemKind; color: string }) {
  const common = {
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };
  switch (kind) {
    case "wave":
      return (
        <g {...common}>
          <path d="M3 9 C5 6.5 7.5 6.5 9.5 9 C11.5 11.5 14 11.5 16 9 C17.5 7.2 19 6.8 21 7.5" />
          <path d="M3 15 C5 12.5 7.5 12.5 9.5 15 C11.5 17.5 14 17.5 16 15 C17.5 13.2 19 12.8 21 13.5" />
        </g>
      );
    case "roof":
      return (
        <g {...common}>
          <path d="M3 12.5 L12 5 L21 12.5" />
          <path d="M5.5 11.5 V19 H18.5 V11.5" />
          <path d="M10 19 V14.5 H14 V19" />
        </g>
      );
    case "leaf":
      return (
        <g {...common}>
          <path d="M5 19 C5 10.5 10 5 19 5 C19 14 14 19 5 19 Z" />
          <path d="M8 16 C10 12 13 9 16 8" />
        </g>
      );
    case "flower":
      return (
        <g transform="translate(12 12)">
          <g fill="none" stroke={color} strokeWidth="2">
            <ellipse cx="0" cy="-5" rx="2.4" ry="3.5" />
            <ellipse cx="0" cy="-5" rx="2.4" ry="3.5" transform="rotate(72)" />
            <ellipse cx="0" cy="-5" rx="2.4" ry="3.5" transform="rotate(144)" />
            <ellipse cx="0" cy="-5" rx="2.4" ry="3.5" transform="rotate(216)" />
            <ellipse cx="0" cy="-5" rx="2.4" ry="3.5" transform="rotate(288)" />
          </g>
          <circle r="2" fill={color} />
        </g>
      );
    case "drop":
      return (
        <g {...common}>
          <path d="M12 3.5 C8 9 5.5 12.5 5.5 16 C5.5 19.8 8.4 22 12 22 C15.6 22 18.5 19.8 18.5 16 C18.5 12.5 16 9 12 3.5 Z" />
          <path d="M9 16.2 C9 18 10.2 19.2 12 19.4" />
        </g>
      );
    case "sun":
    default:
      return (
        <g {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.8 V5.2 M12 18.8 V21.2 M2.8 12 H5.2 M18.8 12 H21.2 M5.5 5.5 L7.2 7.2 M16.8 16.8 L18.5 18.5 M18.5 5.5 L16.8 7.2 M7.2 16.8 L5.5 18.5" />
        </g>
      );
  }
}

type DistrictEmblemProps = {
  color: string;
  size?: number | string;
  variant?: "badge" | "mono";
  monoColor?: string;
  className?: string;
  title?: string;
};

/** District colour plus a matching icon, so districts do not rely on colour alone. */
export function DistrictEmblem({
  color,
  size = 24,
  variant = "badge",
  monoColor = "#fffaf0",
  className,
  title,
}: DistrictEmblemProps) {
  const key = color.toLowerCase();
  const emblem = EMBLEM_BY_COLOR[key] ?? { kind: "sun" as EmblemKind, label: "Market star" };
  if (variant === "mono") {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true" style={{ display: "block" }}>
        <EmblemGlyph kind={emblem.kind} color={monoColor} />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      role={title === "" ? "presentation" : "img"}
      aria-label={title === "" ? undefined : title ?? emblem.label}
      aria-hidden={title === "" ? true : undefined}
      style={{ display: "block", flex: "none" }}
    >
      {title === "" ? null : <title>{title ?? emblem.label}</title>}
      <circle cx="12" cy="12" r="10.7" fill={color} stroke="#2b2523" strokeWidth="1.8" />
      <EmblemGlyph kind={emblem.kind} color="#fffaf0" />
    </svg>
  );
}

export function BrandMark({ size = 44, className }: { size?: number | string; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} role="img" aria-label="Fortune Avenue sign" style={{ display: "block" }}>
      <rect x="2.5" y="2.5" width="43" height="43" rx="13" fill="#d99a2b" stroke="#2b2523" strokeWidth="2.6" />
      <g stroke="#2b2523" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8.5 21.5 L12.5 9.5 H35.5 L39.5 21.5 Z" fill="#fffaf0" />
        <path d="M13.5 9.5 L11.8 21.5 M20.4 9.5 L20 21.5 M27.6 9.5 L28 21.5 M34.5 9.5 L36.2 21.5" fill="none" strokeWidth="1.7" />
        <path d="M10.5 21.5 H37.5 V39 H10.5 Z" fill="#fffaf0" />
        <path d="M20 39 V28 H28 V39" fill="#2f7d4b" />
        <rect x="13" y="25" width="5" height="5.5" rx="1" fill="#f8df9a" strokeWidth="1.6" />
        <rect x="30" y="25" width="5" height="5.5" rx="1" fill="#f8df9a" strokeWidth="1.6" />
        <path d="M14 8 V4.5 L20 6.2 L14 8" fill="#b23a3a" strokeWidth="1.6" />
      </g>
    </svg>
  );
}

export function CardArt({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
