const INK = "#2b2523";

/** Original storybook market-town illustration used on the home screen. */
export function TownHeroArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 760 360"
      className={className}
      role="img"
      aria-label="A cheerful storybook market town with striped awnings, a clock tower, bunting flags, and a winding avenue."
      style={{ display: "block", width: "100%", height: "auto" }}
    >
      <defs>
        <linearGradient id="town-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f9ead0" />
          <stop offset="100%" stopColor="#f6d9a8" />
        </linearGradient>
        <linearGradient id="town-road" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f3dfbf" />
          <stop offset="100%" stopColor="#e2c698" />
        </linearGradient>
        <pattern id="town-cobble" width="34" height="22" patternUnits="userSpaceOnUse">
          <rect x="2" y="2" width="14" height="8" rx="4" fill="none" stroke="#9a7d56" strokeWidth="1" opacity="0.5" />
          <rect x="18" y="12" width="14" height="8" rx="4" fill="none" stroke="#9a7d56" strokeWidth="1" opacity="0.5" />
        </pattern>
      </defs>

      {/* sky and sun */}
      <rect x="0" y="0" width="760" height="360" rx="28" fill="url(#town-sky)" />
      <circle cx="632" cy="76" r="64" fill="#f6d88f" opacity="0.55" />
      <circle cx="632" cy="76" r="38" fill="#f3c65f" stroke={INK} strokeWidth="2.5" />
      <path d="M632 22 V8 M632 144 V130 M578 76 H564 M700 76 H686 M594 38 L584 28 M680 114 L670 104 M670 38 L680 28 M584 114 L594 104" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />

      {/* clouds */}
      <g fill="#fffaf0" stroke={INK} strokeWidth="2.2" strokeLinejoin="round">
        <path d="M74 62 C76 46 95 43 104 54 C113 40 137 45 138 61 C153 60 159 75 148 82 H67 C55 76 60 62 74 62 Z" />
        <path d="M312 48 C315 37 330 35 337 43 C344 33 361 37 362 48 C373 47 378 58 370 63 H308 C300 58 303 48 312 48 Z" opacity="0.9" />
      </g>

      {/* distant hills */}
      <path d="M0 214 C90 162 178 166 250 196 C334 148 444 142 524 186 C610 148 698 158 760 194 V360 H0 Z" fill="#b9d2a3" stroke={INK} strokeWidth="2.5" />
      <path d="M0 244 C112 210 214 224 306 238 C412 206 548 214 760 236 V360 H0 Z" fill="#94bf85" stroke={INK} strokeWidth="2.5" />

      {/* trees behind town */}
      {[
        [72, 222, 1.05],
        [694, 218, 1.12],
        [272, 224, 0.78],
        [486, 220, 0.82],
      ].map(([cx, baseY, scale], index) => (
        <g key={index} transform={`translate(${cx} ${baseY}) scale(${scale})`}>
          <rect x="-5" y="-42" width="10" height="46" rx="4" fill="#8b5e3c" stroke={INK} strokeWidth="2.4" />
          <circle cx="0" cy="-62" r="30" fill={index % 2 === 0 ? "#4d9166" : "#3f8260"} stroke={INK} strokeWidth="2.4" />
          <circle cx="-20" cy="-48" r="18" fill={index % 2 === 0 ? "#5aa275" : "#4b916d"} stroke={INK} strokeWidth="2.4" />
          <circle cx="20" cy="-48" r="18" fill={index % 2 === 0 ? "#5aa275" : "#4b916d"} stroke={INK} strokeWidth="2.4" />
          <circle cx="-10" cy="-72" r="6" fill="#bfe0a6" opacity="0.7" />
        </g>
      ))}

      {/* clock tower / bank */}
      <g stroke={INK} strokeWidth="2.8" strokeLinejoin="round">
        <path d="M340 144 L380 104 L420 144 Z" fill="#6d3fa0" />
        <rect x="348" y="144" width="64" height="134" rx="3" fill="#fffaf0" />
        <rect x="332" y="272" width="96" height="20" rx="4" fill="#e9b94e" />
        <circle cx="380" cy="170" r="22" fill="#f8df9a" />
        <circle cx="380" cy="170" r="15" fill="#fffaf0" />
        <path d="M380 170 V159 M380 170 L389 175" fill="none" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="362" y="206" width="12" height="40" rx="5" fill="#1f5aa6" />
        <rect x="386" y="206" width="12" height="40" rx="5" fill="#1f5aa6" />
        <path d="M360 144 H400" strokeWidth="4" />
        <circle cx="380" cy="112" r="5" fill="#f6d88f" />
      </g>
      <path d="M376 104 V76" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      <path d="M376 77 L402 85 L376 93 Z" fill="#b23a3a" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />

      {/* left building: bakery */}
      <g stroke={INK} strokeWidth="2.8" strokeLinejoin="round">
        <rect x="90" y="174" width="172" height="126" rx="4" fill="#fdf4e3" />
        <path d="M78 176 L118 126 H242 L272 176 Z" fill="#b23a3a" />
        <path d="M124 176 L154 126 H174 L150 176 Z" fill="#d05a4d" strokeWidth="2" />
        {/* striped awning */}
        <path d="M102 208 H250 L260 236 H92 Z" fill="#f6d88f" />
        <path d="M130 208 L120 236 M160 208 L155 236 M190 208 L190 236 M220 208 L225 236" fill="none" stroke="#b23a3a" strokeWidth="12" />
        <path d="M102 208 H250 L260 236 H92 Z" fill="none" />
        <rect x="108" y="246" width="48" height="54" rx="4" fill="#8b5e3c" />
        <rect x="119" y="256" width="26" height="22" rx="3" fill="#f6d88f" strokeWidth="2" />
        <circle cx="146" cy="276" r="2.4" fill={INK} stroke="none" />
        <rect x="176" y="250" width="66" height="40" rx="4" fill="#dbe9f7" />
        <path d="M188 280 L204 268 L216 274 L230 260" fill="none" stroke="#1f5aa6" strokeWidth="3" strokeLinecap="round" />
        {/* roof chimney */}
        <rect x="212" y="116" width="24" height="34" rx="3" fill="#9a5b17" />
        <path d="M206 116 H242" strokeWidth="4" strokeLinecap="round" />
      </g>

      {/* right building: bookshop */}
      <g stroke={INK} strokeWidth="2.8" strokeLinejoin="round">
        <rect x="494" y="190" width="170" height="118" rx="4" fill="#fdf4e3" />
        <path d="M482 192 L516 144 H646 L674 192 Z" fill="#1f5aa6" />
        <path d="M524 144 L510 192 M566 144 L558 192 M610 144 L616 192" fill="none" stroke="#3f78bd" strokeWidth="3" opacity="0.75" />
        <path d="M506 220 H660 L668 246 H498 Z" fill="#fffaf0" />
        <path d="M522 220 L512 246 M552 220 L548 246 M582 220 L582 246 M612 220 L616 246 M642 220 L652 246" fill="none" stroke="#2f7d4b" strokeWidth="14" />
        <path d="M506 220 H660 L668 246 H498 Z" fill="none" />
        <rect x="510" y="258" width="48" height="50" rx="4" fill="#8b5e3c" />
        <rect x="521" y="268" width="26" height="20" rx="3" fill="#f6d88f" strokeWidth="2" />
        <rect x="574" y="260" width="72" height="38" rx="4" fill="#f7dfd7" />
        <path d="M584 288 L600 274 L612 281 L630 268" fill="none" stroke="#b23a3a" strokeWidth="3" strokeLinecap="round" />
        <circle cx="633" cy="268" r="4.5" fill="#e9b94e" strokeWidth="2" />
        {/* hanging sign */}
        <path d="M510 200 V210 M548 200 V210" strokeWidth="2.2" fill="none" />
        <rect x="504" y="208" width="50" height="24" rx="5" fill="#f6d88f" strokeWidth="2.4" />
        <path d="M518 220 H540 M524 215 H534" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      </g>

      {/* winding avenue down the centre */}
      <path d="M312 302 C328 326 304 344 280 360 H506 C488 342 474 322 492 302 L434 302 Z" fill="url(#town-road)" stroke={INK} strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M314 304 C328 326 306 344 284 358 H502 C486 342 476 322 490 304 Z" fill="url(#town-cobble)" opacity="0.85" />
      <path d="M336 302 C344 328 334 346 320 360 H468 C452 344 448 322 464 302 Z" fill="#ead4ae" opacity="0.5" />

      {/* market stalls on the avenue */}
      <g stroke={INK} strokeWidth="2.6" strokeLinejoin="round">
        <rect x="332" y="294" width="8" height="48" rx="3" fill="#9a5b17" />
        <rect x="300" y="286" width="76" height="12" rx="4" fill="#fffaf0" />
        <path d="M300 286 L308 268 H372 L378 286 Z" fill="#2f7d4b" />
        <path d="M322 268 L318 286 M342 268 V286 M362 268 L366 286" fill="none" stroke="#fffaf0" strokeWidth="4" />
        <circle cx="310" cy="306" r="9" fill="#e9b94e" />
        <circle cx="336" cy="306" r="9" fill="#d05a4d" />
      </g>
      <g stroke={INK} strokeWidth="2.6" strokeLinejoin="round">
        <rect x="432" y="304" width="8" height="42" rx="3" fill="#9a5b17" />
        <rect x="408" y="296" width="78" height="12" rx="4" fill="#fffaf0" />
        <path d="M408 296 L416 278 H480 L488 296 Z" fill="#9a5b17" />
        <path d="M430 278 L426 296 M450 278 V296 M470 278 L474 296" fill="none" stroke="#fffaf0" strokeWidth="4" />
        <circle cx="424" cy="316" r="8" fill="#6d3fa0" />
        <circle cx="452" cy="316" r="8" fill="#e9b94e" />
        <circle cx="470" cy="316" r="5" fill="#2f7d4b" />
      </g>

      {/* bunting flags across the town */}
      <path d="M18 86 C120 128 232 124 338 94 C462 58 584 72 742 108" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      {([
        [52, 102, "#b23a3a"],
        [96, 113, "#f6d88f"],
        [142, 120, "#1f5aa6"],
        [190, 121, "#2f7d4b"],
        [238, 115, "#6d3fa0"],
        [288, 105, "#f6d88f"],
        [468, 75, "#b23a3a"],
        [518, 74, "#f6d88f"],
        [568, 78, "#2f7d4b"],
        [618, 86, "#1f5aa6"],
        [668, 95, "#e9b94e"],
        [716, 104, "#6d3fa0"],
      ] as [number, number, string][]).map(([x, y, color], index) => (
        <path
          key={index}
          d={`M${x - 11} ${y} L${x + 11} ${y + 1} L${x} ${y + 26} Z`}
          fill={color}
          stroke={INK}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      ))}

      {/* street lamps */}
      {[
        { x: 284, y: 258, dir: 1 },
        { x: 504, y: 264, dir: -1 },
      ].map(({ x, y, dir }, index) => (
        <g key={index} stroke={INK} strokeWidth="2.6" strokeLinecap="round">
          <path d={`M${x} ${y} V${y + 74}`} fill="none" />
          <path d={`M${x} ${y} Q${x + 16 * dir} ${y - 8} ${x + 24 * dir} ${y + 2}`} fill="none" />
          <path d={`M${x + 24 * dir} ${y + 2} V${y + 14}`} fill="none" />
          <rect x={x + 24 * dir - 8} y={y + 14} width="16" height="20" rx="4" fill="#f6d88f" />
          <path d={`M${x - 10} ${y + 76} H${x + 10}`} />
        </g>
      ))}

      {/* foreground flower tufts */}
      <g stroke={INK} strokeWidth="2.2" strokeLinecap="round">
        <path d="M36 322 C38 306 40 302 42 294 M50 322 C50 310 56 302 58 296 M64 322 C64 312 62 306 60 300" fill="none" />
        <circle cx="42" cy="292" r="6" fill="#f2bf5b" />
        <circle cx="58" cy="294" r="6" fill="#d05a4d" />
        <circle cx="60" cy="298" r="5" fill="#fffaf0" />
        <path d="M702 328 C704 314 708 306 710 298 M716 328 C716 316 720 310 724 304" fill="none" />
        <circle cx="710" cy="296" r="6" fill="#d05a4d" />
        <circle cx="724" cy="302" r="6" fill="#f2bf5b" />
      </g>

      {/* frame */}
      <rect x="2" y="2" width="756" height="356" rx="27" fill="none" stroke={INK} strokeWidth="3.5" />
    </svg>
  );
}

/** Decorative corner flourish for setup and results panels. */
export function StorySwirl({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 40" className={className} aria-hidden="true">
      <path d="M4 20 H36 M84 20 H116" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="2 6" />
      <path d="M60 6 L65 16 L75 17 L67 24 L69 34 L60 29 L51 34 L53 24 L45 17 L55 16 Z" fill="currentColor" />
      <circle cx="40" cy="20" r="2.5" fill="currentColor" />
      <circle cx="80" cy="20" r="2.5" fill="currentColor" />
    </svg>
  );
}
