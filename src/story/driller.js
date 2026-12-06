// The Driller, "the Driller": an original, upcoming character. Portrait drawn in the same style as the eight playable ones.
export const DRILLER_ACCENT = '#f59e0b';
export function drillerSVG(accent = DRILLER_ACCENT, team = '#ef4444') {
    return `<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs><linearGradient id="pgdriller" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${accent}" stop-opacity=".38"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></linearGradient>
        <radialGradient id="lampdriller"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fde68a" stop-opacity="0"/></radialGradient></defs>
        <circle cx="64" cy="64" r="60" fill="url(#pgdriller)"/>
        <path d="M2 128 Q4 88 40 80 L88 80 Q124 88 126 128 Z" fill="${team}"/><path d="M2 128 Q4 88 40 80 L50 80 Q30 100 32 128 Z" fill="#000" opacity=".25"/><path d="M12 128 Q16 96 44 88 L84 88 Q112 96 116 128 Z" fill="#3b2a1a"/>
        <path d="M6 128 Q10 92 42 84 L52 84 Q36 100 38 128 Z" fill="#241a10"/>
        <path d="M30 128 L46 88 L56 86 L50 128 Z M80 128 L74 86 L84 88 L100 128 Z" fill="#7c2d12"/>
        <path d="M18 112 Q40 98 66 100" stroke="${accent}" stroke-width="3" fill="none" opacity=".9"/>
        <rect x="58" y="70" width="20" height="18" rx="6" fill="#8a5a3a"/>
        <path d="M48 40 Q48 24 68 24 Q96 24 98 48 Q100 64 90 72 L66 74 Q50 70 48 56 Z" fill="#d6a77a"/>
        <ellipse cx="72" cy="62" rx="9" ry="4.5" fill="#3a2a20" opacity=".55"/>
        <path d="M78 42 L98 40" stroke="#2a1d14" stroke-width="4" stroke-linecap="round"/>
        <path d="M46 50 L98 46" stroke="#1f1410" stroke-width="3" stroke-linecap="round"/><rect x="78" y="41" width="20" height="16" rx="5" fill="#dc2626" stroke="#1f1410" stroke-width="2.5"/><path d="M82 45 L88 44" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/>
        <path d="M70 66 Q80 70 90 65" stroke="#7c2d12" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <path d="M43 40 Q44 8 72 8 Q102 8 104 40 L100 44 Q74 32 46 46 Z" fill="${accent}"/>
        <path d="M54 14 Q74 4 98 18" stroke="#fff" stroke-width="2" fill="none" opacity=".55"/>
        <path d="M71 8 L71 30" stroke="#b45309" stroke-width="3"/>
        <circle cx="92" cy="24" r="14" fill="url(#lampdriller)"/><circle cx="92" cy="24" r="6.5" fill="#fff"/><circle cx="92" cy="24" r="6.5" fill="none" stroke="#92400e" stroke-width="2"/>
        <rect x="98" y="102" width="26" height="26" rx="4" fill="#b45309"/>
        <circle cx="111" cy="104" r="12" fill="#92400e"/><circle cx="111" cy="104" r="12" fill="none" stroke="#fbbf24" stroke-width="2.5"/>
        <path d="M99 100 L111 58 L123 100 Z" fill="#fbbf24"/>
        <path d="M102 92 L120 86 M104 81 L118 76 M107 71 L115 68" stroke="#92400e" stroke-width="3" stroke-linecap="round"/>
        <path d="M111 58 L111 98" stroke="#fff" stroke-width="2" opacity=".5"/>
    </svg>`;
}
