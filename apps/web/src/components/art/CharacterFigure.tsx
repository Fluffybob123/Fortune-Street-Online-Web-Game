import type { ReactNode } from "react";
import { catalogColor, type CharacterLook } from "@fortune-avenue/shared";

const INK = "#2b2523";

function backHair(style: string, hair: string): ReactNode {
  const stroke = { stroke: INK, strokeWidth: 2.5, strokeLinejoin: "round" as const };
  switch (style) {
    case "bob":
      return (
        <path
          d="M35 58 C33 32 47 21 60 21 C74 21 87 32 85 58 C85 66 84 72 80 75 L40 75 C36 72 35 66 35 58 Z"
          fill={hair}
          {...stroke}
        />
      );
    case "curls":
      return (
        <path
          d="M35 56 C29 48 34 38 40 35 C38 25 49 19 56 24 C60 16 72 17 75 25 C85 24 92 37 85 45 C90 52 86 62 81 62 L39 62 C34 62 32 59 35 56 Z"
          fill={hair}
          {...stroke}
        />
      );
    case "swoop":
      return (
        <path
          d="M35 58 C32 34 47 21 62 22 C78 22 89 37 84 61 C83 67 80 68 77 64 L43 64 C40 69 36 66 35 58 Z"
          fill={hair}
          {...stroke}
        />
      );
    case "tousled":
      return (
        <path
          d="M37 56 C31 42 36 24 50 21 C54 16 63 15 68 20 C82 20 90 36 84 56 C82 62 79 65 76 61 L44 61 C41 65 38 62 37 56 Z"
          fill={hair}
          {...stroke}
        />
      );
    case "braids":
      return (
        <path
          d="M37 55 C35 35 48 23 60 23 C73 23 86 35 83 55 C78 41 70 34 60 34 C50 34 42 41 37 55 Z"
          fill={hair}
          {...stroke}
        />
      );
    case "bun":
    default:
      return (
        <>
          <path d="M38 55 C35 35 48 23 60 23 C73 23 86 35 83 55 Z" fill={hair} {...stroke} />
          <circle cx="60" cy="15.5" r="9" fill={hair} {...stroke} />
        </>
      );
  }
}

function frontHair(style: string, hair: string): ReactNode {
  const stroke = { stroke: INK, strokeWidth: 2.2, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  switch (style) {
    case "bob":
      return (
        <>
          <path d="M39 45 C40 29 51 24 60 24 C70 24 80 30 81 45 C75 40 69 38 60 39 C52 38 45 40 39 45 Z" fill={hair} {...stroke} />
          <path d="M37 43 C33 54 35 67 40 72 C40 60 41 52 43 46 Z" fill={hair} {...stroke} />
          <path d="M83 43 C87 54 85 67 80 72 C80 60 79 52 77 46 Z" fill={hair} {...stroke} />
        </>
      );
    case "curls": {
      const curls: [number, number, number][] = [
        [43, 42, 6.8],
        [51, 33, 7.5],
        [61, 30, 7.5],
        [71, 33, 7.5],
        [78, 42, 6.8],
        [38, 52, 5.6],
        [82, 52, 5.6],
      ];
      return (
        <>
          {curls.map(([cx, cy, r], index) => (
            <circle key={index} cx={cx} cy={cy} r={r} fill={hair} {...stroke} />
          ))}
        </>
      );
    }
    case "braids": {
      const left = [66, 76, 86, 96];
      const right = [66, 76, 86, 96];
      return (
        <>
          <path d="M40 42 C46 29 56 26 60 28 C64 26 74 29 80 42 C72 37 65 36 60 37 C55 36 48 37 40 42 Z" fill={hair} {...stroke} />
          {left.map((y, index) => (
            <ellipse key={`l${y}`} cx={34 + (index % 2 === 0 ? -0.6 : 0.8)} cy={y} rx="5.4" ry="6.4" fill={hair} {...stroke} />
          ))}
          {right.map((y, index) => (
            <ellipse key={`r${y}`} cx={86 + (index % 2 === 0 ? 0.6 : -0.8)} cy={y} rx="5.4" ry="6.4" fill={hair} {...stroke} />
          ))}
          <ellipse cx="34" cy="103" rx="4.2" ry="3.4" fill={hair} {...stroke} />
          <ellipse cx="86" cy="103" rx="4.2" ry="3.4" fill={hair} {...stroke} />
        </>
      );
    }
    case "bun":
      return (
        <>
          <path d="M41 42 C47 30 67 25 79 40 C72 35 64 36 57 41 C52 37 46 38 41 42 Z" fill={hair} {...stroke} />
          <path d="M39 44 C36 52 37 60 40 65" fill="none" {...stroke} />
          <path d="M81 44 C84 52 83 60 80 65" fill="none" {...stroke} />
        </>
      );
    case "swoop":
      return (
        <>
          <path d="M39 43 C45 29 63 24 80 36 C82 38 82 42 79 43 C72 37 64 34 57 38 C52 44 45 47 39 43 Z" fill={hair} {...stroke} />
          <path d="M42 42 C38 50 38 58 40 64" fill="none" {...stroke} />
        </>
      );
    case "tousled":
    default:
      return (
        <>
          <path d="M40 43 C43 30 54 25 61 28 C65 26 75 30 80 43 C73 38 67 37 61 40 C57 36 48 37 40 43 Z" fill={hair} {...stroke} />
          <path d="M51 22 C54 16.5 61 17 62.5 22.5" fill="none" {...stroke} />
          <path d="M70 21.5 C73 18 78 20 78 25" fill="none" {...stroke} />
        </>
      );
  }
}

function outfitLayers(outfit: string, primary: string, secondary: string): ReactNode {
  const stroke = { stroke: INK, strokeWidth: 2.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  switch (outfit) {
    case "vest":
      return (
        <>
          <path d="M45 86 C50 83 55 83 60 86 C65 83 70 83 75 86 L81 140 Q60 146 39 140 Z" fill={secondary} {...stroke} />
          <path d="M45 86 L54 86 L60 96 L66 86 L75 86 L79 134 L64 141 H56 L41 134 Z" fill={primary} {...stroke} />
          <path d="M60 96 V140" fill="none" {...stroke} strokeWidth="2" />
          {[104, 112, 120, 128].map((cy) => (
            <circle key={cy} cx="60" cy={cy} r="1.6" fill={secondary} stroke={INK} strokeWidth="0.9" />
          ))}
          <path d="M45 134 Q60 140 75 134" fill="none" stroke={INK} strokeWidth="2" />
        </>
      );
    case "coat":
      return (
        <>
          <path d="M45 86 C50 83 55 82 60 86 C65 82 70 83 75 86 L85 151 Q60 158 35 151 Z" fill={primary} {...stroke} />
          <path d="M45 86 L60 98 L53 114 L42 92 Z" fill={secondary} {...stroke} strokeWidth="2.2" />
          <path d="M75 86 L60 98 L67 114 L78 92 Z" fill={secondary} {...stroke} strokeWidth="2.2" />
          <path d="M60 98 V153" fill="none" {...stroke} strokeWidth="2" />
          {[111, 124, 137].map((cy) => (
            <circle key={cy} cx="66" cy={cy} r="1.8" fill={secondary} stroke={INK} strokeWidth="0.9" />
          ))}
          <path d="M42 138 H54" fill="none" stroke={INK} strokeWidth="2" />
          <path d="M66 138 H78" fill="none" stroke={INK} strokeWidth="2" />
        </>
      );
    case "apron":
      return (
        <>
          <path d="M45 86 C50 83 55 82 60 86 C65 82 70 83 75 86 L83 145 Q60 150 37 145 Z" fill={primary} {...stroke} />
          <path d="M50 87 L58 86 L60 91 L62 86 L70 87 L73 141 Q60 146 47 141 Z" fill={secondary} {...stroke} strokeWidth="2.2" />
          <path d="M46 112 H74" fill="none" stroke={INK} strokeWidth="2" />
          <path d="M55 128 H65 V136 Q60 140 55 136 Z" fill="#fffaf0" stroke={INK} strokeWidth="1.6" opacity="0.8" />
        </>
      );
    case "tunic":
    default:
      return (
        <>
          <path d="M45 86 C50 83 55 82 60 86 C65 82 70 83 75 86 L82 141 C74 146 46 146 38 141 Z" fill={primary} {...stroke} />
          <path d="M40.5 116 Q60 121 79.5 116 L81 125 Q60 130 39 125 Z" fill={secondary} {...stroke} strokeWidth="2.2" />
          <path d="M51 84 L60 95 L69 84" fill="none" {...stroke} />
          <path d="M42 138 Q60 143 78 138" fill="none" stroke={secondary} strokeWidth="3" opacity="0.85" />
        </>
      );
  }
}

function accessoryLayer(accessory: string, primary: string, secondary: string): ReactNode {
  switch (accessory) {
    case "glasses":
      return (
        <g stroke={INK} strokeWidth="2" fill="rgba(255,255,255,0.22)">
          <circle cx="51.5" cy="55" r="6.6" />
          <circle cx="68.5" cy="55" r="6.6" />
          <path d="M58.1 55 Q60 53.5 61.9 55 M44.9 55 L40.5 53 M75.1 55 L79.5 53" fill="none" />
        </g>
      );
    case "beret":
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
          <path d="M33 34 C37 18 61 13 80 24 C86 27 86 33 79 35 C64 30 47 33 36 39 Z" fill={primary} />
          <path d="M63 16 C62 12.5 65 11 67.5 12.5" fill="none" />
          <ellipse cx="38" cy="37" rx="5.5" ry="2.2" fill={secondary} transform="rotate(-18 38 37)" />
        </g>
      );
    case "scarf":
      return (
        <g stroke={INK} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
          <path d="M46 77 C52 83 68 83 74 77 L77 86 C69 92 51 92 43 86 Z" fill={secondary} />
          <path d="M67 87 L76 108 L69 111 L61 90 Z" fill={secondary} />
          <path d="M49 82 C55 86 65 86 71 82" fill="none" stroke={primary} strokeWidth="1.6" />
          <path d="M64 95 L70 106" fill="none" stroke={primary} strokeWidth="1.6" />
        </g>
      );
    case "flower": {
      const petal = secondary.toLowerCase() === "#fffaf0" ? "#f2bf5b" : "#fffaf0";
      return (
        <g transform="translate(40 35)" stroke={INK} strokeWidth="1.5">
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse key={angle} cx="0" cy="-4.2" rx="2.8" ry="3.6" fill={petal} transform={`rotate(${angle})`} />
          ))}
          <circle r="2.4" fill={primary} />
        </g>
      );
    }
    case "headband":
      return (
        <g fill="none" strokeLinecap="round">
          <path d="M40 39 C48 25 70 23 80 37" stroke={INK} strokeWidth="6" />
          <path d="M40 39 C48 25 70 23 80 37" stroke={secondary} strokeWidth="3.2" />
        </g>
      );
    case "none":
    default:
      return null;
  }
}

function EmblemBadge({ emblem, primary: _primary, secondary: _secondary, cy }: { emblem: string; primary: string; secondary: string; cy: number }) {
  let icon: ReactNode;
  switch (emblem) {
    case "leaf":
      icon = (
        <>
          <path d="M3.5 12.5 C3.5 6.8 7.5 3.5 12.8 3.5 C12.8 9 9.5 12.5 3.5 12.5 Z" fill="#3f8f5a" stroke={INK} strokeWidth="0.95" />
          <path d="M5.8 10.6 C7.2 8.2 9.2 6.4 11.2 5.5" fill="none" stroke={INK} strokeWidth="0.8" />
        </>
      );
      break;
    case "wave":
      icon = (
        <g fill="none" stroke="#2f68a0" strokeWidth="1.55" strokeLinecap="round">
          <path d="M2.5 6 C4.2 4 5.8 4 7.4 6 C9 8 10.8 8 12.4 6 C13.2 5 14 4.5 14.8 4.7" />
          <path d="M2.5 10.5 C4.2 8.5 5.8 8.5 7.4 10.5 C9 12.5 10.8 12.5 12.4 10.5 C13.2 9.5 14 9 14.8 9.2" />
        </g>
      );
      break;
    case "star":
      icon = (
        <path
          d="M8 2.8 L9.5 6.2 L13.2 6.5 L10.4 8.9 L11.3 12.5 L8 10.6 L4.7 12.5 L5.6 8.9 L2.8 6.5 L6.5 6.2 Z"
          fill="#e2a12f"
          stroke={INK}
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
      );
      break;
    case "lantern":
      icon = (
        <g stroke={INK} strokeWidth="0.95" fill="none" strokeLinecap="round">
          <rect x="5.2" y="5.8" width="5.6" height="6.6" rx="1.6" fill="#e2a12f" />
          <path d="M6 5.8 C6 3.2 10 3.2 10 5.8 M8 12.4 V13.6 M4.8 8.2 L3.2 7.2 M4.8 10.6 L3.2 11.6 M11.2 8.2 L12.8 7.2 M11.2 10.6 L12.8 11.6" />
        </g>
      );
      break;
    case "feather":
      icon = (
        <>
          <path d="M3.5 12.5 C3.5 7.2 7.2 3.5 12.8 3 C12.2 8.8 8.8 12.2 3.5 12.5 Z" fill="#9fc9cc" stroke={INK} strokeWidth="0.95" strokeLinejoin="round" />
          <path d="M4.2 12 L10.8 5.4" fill="none" stroke={INK} strokeWidth="0.8" strokeLinecap="round" />
        </>
      );
      break;
    case "key":
      icon = (
        <g fill="none" stroke="#a96812" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="5.4" cy="5.8" r="2.2" />
          <path d="M7 7.4 L12.6 13 M10.4 10.8 L12.4 9.2 M11.9 12.3 L13.5 11" />
        </g>
      );
      break;
    case "moon":
      icon = (
        <path
          d="M10.2 2.4 A6 6 0 1 0 13.8 11 A5 5 0 0 1 10.2 2.4 Z"
          fill="#e9c46a"
          stroke={INK}
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
      );
      break;
    case "sun":
    default:
      icon = (
        <g strokeLinecap="round">
          <circle cx="8" cy="8" r="2.7" fill="#e2a12f" stroke={INK} strokeWidth="0.95" />
          <path d="M8 1.8 V3.4 M8 12.6 V14.2 M1.8 8 H3.4 M12.6 8 H14.2 M3.6 3.6 L4.8 4.8 M11.2 11.2 L12.4 12.4 M12.4 3.6 L11.2 4.8 M4.8 11.2 L3.6 12.4" fill="none" stroke="#b37410" strokeWidth="1.1" />
        </g>
      );
      break;
  }
  return (
    <g transform={`translate(${60 - 8.6} ${cy - 8.6})`}>
      <circle cx="8.6" cy="8.6" r="8.6" fill="#fffaf0" stroke={INK} strokeWidth="2" />
      {icon}
    </g>
  );
}

/**
 * The shared vector figure used by both <Avatar> (cropped bust) and <Standee> (full body).
 * View box: 0 0 120 190.
 */
export function CharacterFigure({ look }: { look: CharacterLook }) {
  const skin = catalogColor("skinTones", look.skinTone, "#e7bfae");
  const hair = catalogColor("hairColors", look.hairColor, "#6e3d25");
  const eye = catalogColor("eyeColors", look.eyeColor, "#4a5568");
  const primary = catalogColor("outfitPrimary", look.outfitPrimary, "#3f7d55");
  const secondary = catalogColor("outfitSecondary", look.outfitSecondary, "#f4ead2");
  const sleeve = look.outfit === "vest" ? secondary : primary;
  const emblemY = look.outfit === "apron" ? 116 : 112;
  const faceStroke = { stroke: INK, strokeWidth: 2.4, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {backHair(look.hairStyle, hair)}

      {/* legs and shoes */}
      <rect x="50" y="138" width="9" height="29" rx="4" fill="#5b4a40" {...faceStroke} />
      <rect x="61" y="138" width="9" height="29" rx="4" fill="#5b4a40" {...faceStroke} />
      <ellipse cx="53.5" cy="169" rx="8.5" ry="5" fill="#3a2e29" {...faceStroke} />
      <ellipse cx="66.5" cy="169" rx="8.5" ry="5" fill="#3a2e29" {...faceStroke} />

      {/* arms behind the torso */}
      <path d="M45 87 C37 92 32 110 31 126 C30.5 131 35 134 39 130 C41 118 44 104 49 94 Z" fill={sleeve} {...faceStroke} />
      <path d="M75 87 C83 92 88 110 89 126 C89.5 131 85 134 81 130 C79 118 76 104 71 94 Z" fill={sleeve} {...faceStroke} />
      <circle cx="34.5" cy="132" r="5" fill={skin} {...faceStroke} strokeWidth="2.2" />
      <circle cx="85.5" cy="132" r="5" fill={skin} {...faceStroke} strokeWidth="2.2" />

      {outfitLayers(look.outfit, primary, secondary)}
      <EmblemBadge emblem={look.emblem} primary={primary} secondary={secondary} cy={emblemY} />

      {/* neck, ears, head */}
      <rect x="54.5" y="72" width="11" height="14" rx="4" fill={skin} {...faceStroke} />
      <circle cx="38.6" cy="56" r="4.6" fill={skin} {...faceStroke} strokeWidth="2.2" />
      <circle cx="81.4" cy="56" r="4.6" fill={skin} {...faceStroke} strokeWidth="2.2" />
      <ellipse cx="60" cy="53" rx="21" ry="23.5" fill={skin} {...faceStroke} strokeWidth="2.6" />

      {/* face */}
      <ellipse cx="51.5" cy="55" rx="3.6" ry="4.4" fill="#fffaf0" stroke={INK} strokeWidth="1.4" />
      <ellipse cx="68.5" cy="55" rx="3.6" ry="4.4" fill="#fffaf0" stroke={INK} strokeWidth="1.4" />
      <circle cx="51.9" cy="55.4" r="2.1" fill={eye} stroke={INK} strokeWidth="0.7" />
      <circle cx="68.1" cy="55.4" r="2.1" fill={eye} stroke={INK} strokeWidth="0.7" />
      <circle cx="51.2" cy="54.6" r="0.7" fill="#fffaf0" />
      <circle cx="67.4" cy="54.6" r="0.7" fill="#fffaf0" />
      <path d="M46.8 48.7 Q51.3 46.8 56 48.9" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
      <path d="M64 48.9 Q68.7 46.8 73.2 48.7" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
      <path d="M60 57.2 C58.8 60.2 59.4 61.7 61.2 61.8" fill="none" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M55.2 64.8 C57.4 67.3 62.6 67.3 64.8 64.8" fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="45.8" cy="62" r="3.1" fill="#e8836b" opacity="0.32" />
      <circle cx="74.2" cy="62" r="3.1" fill="#e8836b" opacity="0.32" />

      {frontHair(look.hairStyle, hair)}
      {accessoryLayer(look.accessory, primary, secondary)}
    </g>
  );
}
