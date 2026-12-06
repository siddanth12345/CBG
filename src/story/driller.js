// The Driller, "the Driller": an original, upcoming character. Portrait drawn in the same style as the eight playable ones.
export const DRILLER_ACCENT = '#f59e0b';
export function drillerSVG(accent = DRILLER_ACCENT, team = '#ef4444') {
    return `<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs><linearGradient id="pgdriller" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${accent}" stop-opacity=".38"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></linearGradient>
        <radialGradient id="lampdriller"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fde68a" stop-opacity="0"/></radialGradient></defs>
        <circle cx="64" cy="64" r="60" fill="url(#pgdriller)"/>
        <path d="M2 128 Q4 88 40 80 L88 80 Q124 88 126 128 Z" fill="${team}"/><path d="M2 128 Q4 88 40 80 L50 80 Q30 100 32 128 Z" fill="#000" opacity=".25"/><path d="M12 128 Q16 96 44 88 L84 88 Q112 96 116 128 Z" fill="#1f2937"/><path d="M44 88 L58 88 L64 128 L28 128 Q30 104 44 88 Z M84 88 L70 88 L64 128 L100 128 Q98 104 84 88 Z" fill="${team}"/><path d="M44 88 L58 88 L60 108 Z M84 88 L70 88 L68 108 Z" fill="#fff" opacity=".35"/><path d="M64 92 L64 128" stroke="#e2e8f0" stroke-width="2"/><path d="M34 124 Q50 118 52 110 Q52 102 44 102 Q38 103 40 109 M94 124 Q78 118 76 110 Q76 102 84 102 Q90 103 88 109" stroke="#fff" stroke-width="2.4" fill="none" opacity=".6" stroke-linecap="round"/>
        <path d="M6 128 Q10 92 42 84 L52 84 Q36 100 38 128 Z" fill="#241a10"/>
        
        <path d="M18 112 Q40 98 66 100" stroke="${accent}" stroke-width="3" fill="none" opacity=".9"/>
        <rect x="58" y="70" width="20" height="18" rx="6" fill="#8a5a3a"/>
        <path d="M48 40 Q48 24 68 24 Q96 24 98 48 Q100 64 90 72 L66 74 Q50 70 48 56 Z" fill="#d6a77a"/>
        <ellipse cx="72" cy="62" rx="9" ry="4.5" fill="#3a2a20" opacity=".55"/>
        <path d="M78 42 L98 40" stroke="#2a1d14" stroke-width="4" stroke-linecap="round"/>
        <path d="M42 50 L50 49" stroke="#1f1410" stroke-width="3" stroke-linecap="round"/><path d="M70 40 L88 37 L98 47 L94 60 L76 62 L66 52 Z" fill="#f97316" opacity=".92"/><path d="M76 46 L86 43" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>
        <path d="M70 66 Q80 70 90 65" stroke="#7c2d12" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <path d="M45 54 Q38 32 48 22 L38 10 L58 14 L58 -2 L72 12 L84 0 L88 16 L104 8 L98 28 Q106 38 100 46 Q86 33 70 37 Q54 41 45 54 Z" fill="#2563eb"/><path d="M52 24 Q70 14 92 22" stroke="#93c5fd" stroke-width="2.5" fill="none" opacity=".7" stroke-linecap="round"/><path d="M60 8 L64 22 M80 8 L78 22" stroke="#1d4ed8" stroke-width="2.5" stroke-linecap="round"/>
        <rect x="98" y="102" width="26" height="26" rx="4" fill="#94a3b8"/>
        <circle cx="111" cy="104" r="12" fill="#64748b"/><circle cx="111" cy="104" r="12" fill="none" stroke="#fbbf24" stroke-width="2.5"/>
        <path d="M96 100 L111 50 L126 100 Z" fill="#fbbf24" opacity=".25"/><path d="M99 100 L111 58 L123 100 Z" fill="#cbd5e1"/>
        <path d="M102 92 L120 86 M104 81 L118 76 M107 71 L115 68" stroke="#fbbf24" stroke-width="3" stroke-linecap="round"/>
        <path d="M111 58 L111 98" stroke="#fff" stroke-width="2" opacity=".5"/>
    </svg>`;
}
