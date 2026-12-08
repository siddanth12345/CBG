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
        <rect x="58" y="70" width="20" height="18" rx="6" fill="#dcb9a2"/>
        <path d="M48 40 Q48 24 68 24 Q96 24 98 48 Q100 64 90 72 L66 74 Q50 70 48 56 Z" fill="#f6dfcd"/>
        
        
        <path d="M70 40 L88 37 L98 47 L94 60 L76 62 L66 52 Z" fill="#f97316" opacity=".92"/><path d="M76 46 L86 43" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>
        <path d="M70 66 Q80 70 90 65" stroke="#7c2d12" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <g>
          <path d="M44 56 Q34 40 40 26 Q30 22 26 10 Q40 12 46 18 Q44 4 52 -6 Q58 6 62 12 Q66 -4 78 -8 Q80 6 82 12 Q92 0 106 -2 Q100 10 98 18 Q112 14 122 18 Q110 26 104 32 Q112 38 112 48 Q104 44 100 46 Q92 30 70 34 Q52 38 44 56 Z" fill="#1d4ed8"/>
          <path d="M46 52 Q40 36 48 28 Q52 40 62 42 Q80 34 98 46 Q102 36 96 30 Q108 34 110 46 Q100 40 90 38 Q70 34 56 42 Z" fill="#1e40af"/>
          <path d="M52 20 Q50 6 56 -2 Q60 8 62 16 Z M70 14 Q72 0 80 -4 Q80 8 80 16 Z M88 16 Q94 4 104 2 Q100 12 98 20 Z" fill="#3b82f6"/>
          <path d="M66 36 L56 58 Q60 50 62 44 Z M74 34 L70 50 Q74 44 76 38 Z M86 36 L90 50 Q88 44 84 38 Z" fill="#1d4ed8"/>
          <path d="M48 24 Q58 10 74 12 M60 6 Q70 -2 82 2 M90 12 Q98 8 106 10 M50 34 Q44 40 44 50" stroke="#93c5fd" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".85"/>
          <path d="M46 56 Q38 62 40 74 Q46 66 48 58 Z M98 50 Q108 56 106 70 Q98 62 96 54 Z" fill="#1d4ed8"/>
        </g>
        <rect x="98" y="102" width="26" height="26" rx="4" fill="#94a3b8"/>
        <circle cx="111" cy="104" r="12" fill="#64748b"/><circle cx="111" cy="104" r="12" fill="none" stroke="#fbbf24" stroke-width="2.5"/>
        <path d="M96 100 L111 50 L126 100 Z" fill="#fbbf24" opacity=".25"/><path d="M99 100 L111 58 L123 100 Z" fill="#cbd5e1"/>
        <path d="M102 92 L120 86 M104 81 L118 76 M107 71 L115 68" stroke="#fbbf24" stroke-width="3" stroke-linecap="round"/>
        <path d="M111 58 L111 98" stroke="#fff" stroke-width="2" opacity=".5"/>
    </svg>`;
}
