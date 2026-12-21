'use client';

import type { FixtureTemplateMeta } from './templates/types';

interface TemplateThumbnailProps {
  template: FixtureTemplateMeta;
  themeId?: string;
  compact?: boolean;
}

/**
 * True-to-layout miniature visual preview of each fixture graphic template.
 * Lets admins see exact framing, visual style, hero structure, and theme colors
 * before switching templates.
 */
export default function TemplateThumbnail({ template, themeId, compact = false }: TemplateThumbnailProps) {
  const activeTheme = template.themes.find(t => t.id === themeId) ?? template.themes[0];
  const accent = activeTheme?.swatch || template.previewAccent;

  if (template.id === 'arena-a4') {
    const isGold = activeTheme?.id === 'gold';
    const primary = isGold ? '#edb52f' : '#ff1427';
    const dark = isGold ? '#5c3906' : '#6c0009';
    const soft = isGold ? '#fde39a' : '#ff9ca5';

    return (
      <svg
        viewBox="0 0 210 297"
        role="img"
        aria-label={`${template.name} layout preview`}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          borderRadius: compact ? 4 : 6,
          background: '#0a090d',
        }}
      >
        <defs>
          <linearGradient id={`arena-bg-${compact ? 'c' : 'l'}-${activeTheme?.id || 'r'}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={isGold ? '#291d0c' : '#2a0910'} />
            <stop offset="45%" stopColor="#120f15" />
            <stop offset="100%" stopColor={isGold ? '#1c1409' : '#1b070b'} />
          </linearGradient>
          <linearGradient id={`arena-rib-${compact ? 'c' : 'l'}-${activeTheme?.id || 'r'}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={primary} />
            <stop offset="50%" stopColor={dark} />
            <stop offset="100%" stopColor={primary} />
          </linearGradient>
        </defs>

        {/* Textured dark arena backdrop */}
        <rect width="210" height="297" fill={`url(#arena-bg-${compact ? 'c' : 'l'}-${activeTheme?.id || 'r'})`} />
        <image
          href="/fixtures/a4-arena-paper.webp"
          width="210"
          height="297"
          preserveAspectRatio="xMidYMid slice"
          opacity={0.48}
          style={{ filter: isGold ? 'hue-rotate(40deg)' : undefined }}
        />
        <rect width="210" height="297" fill="rgba(6,6,9,0.28)" />

        {/* Top logos */}
        <circle cx="24" cy="20" r="10" fill="#17161d" stroke={soft} strokeWidth="1.2" opacity="0.9" />
        <text x="24" y="23" textAnchor="middle" fill="#fff" fontSize="6" fontWeight="800" fontFamily="Arial, sans-serif">BV</text>
        <rect x="166" y="13" width="32" height="11" rx="2" fill="rgba(255,255,255,0.12)" />
        <text x="182" y="20.5" textAnchor="middle" fill="#fff" fontSize="5.2" fontWeight="800" fontFamily="Arial, sans-serif">MLBB</text>

        {/* Event eyebrow & distressed MATCHDAY headline */}
        <text x="105" y="34" textAnchor="middle" fill={soft} fontSize="5.2" fontWeight="700" letterSpacing="1.6" fontFamily="Arial, sans-serif">
          BOTSVILLE SEASON 3
        </text>
        <text x="105" y="57" textAnchor="middle" fill="#ffffff" fontSize="25" fontWeight="900" fontStyle="italic" letterSpacing="-0.5" fontFamily="Impact, Arial Black, sans-serif">
          MATCHDAY
        </text>

        {/* Angled title ribbon */}
        <polygon points="54,62 162,62 156,72 48,72" fill={`url(#arena-rib-${compact ? 'c' : 'l'}-${activeTheme?.id || 'r'})`} stroke={soft} strokeWidth="0.7" />
        <text x="105" y="69" textAnchor="middle" fill="#fff" fontSize="5.8" fontWeight="800" letterSpacing="1" fontFamily="Arial, sans-serif">
          MATCHDAY FIXTURES
        </text>

        {/* Spotlight Hero Card 1 */}
        <g transform="translate(8, 80)">
          <polygon points="6,0 188,0 194,6 194,54 188,60 6,60 0,54 0,6" fill="rgba(8,7,11,0.78)" stroke={primary} strokeWidth="1.5" />
          {/* Player cutout silhouettes */}
          <ellipse cx="22" cy="40" rx="14" ry="18" fill={primary} opacity="0.22" />
          <circle cx="22" cy="18" r="7" fill="#e5e7eb" opacity="0.26" />
          <path d="M10 56 Q22 30 34 56 Z" fill="#e5e7eb" opacity="0.22" />
          <ellipse cx="172" cy="40" rx="14" ry="18" fill={primary} opacity="0.22" />
          <circle cx="172" cy="18" r="7" fill="#e5e7eb" opacity="0.26" />
          <path d="M160 56 Q172 30 184 56 Z" fill="#e5e7eb" opacity="0.22" />
          {/* Team marks + VS */}
          <circle cx="64" cy="24" r="9" fill="#181820" stroke={soft} strokeWidth="1" />
          <rect x="49" y="37" width="30" height="4.5" rx="1" fill="#ffffff" opacity="0.88" />
          <circle cx="130" cy="24" r="9" fill="#181820" stroke={soft} strokeWidth="1" />
          <rect x="115" y="37" width="30" height="4.5" rx="1" fill="#ffffff" opacity="0.88" />
          <text x="97" y="32" textAnchor="middle" fill="#fff" fontSize="14" fontWeight="900" fontStyle="italic" fontFamily="Impact, Arial, sans-serif">VS</text>
          {/* Time ribbon */}
          <polygon points="78,49 119,49 116,59 75,59" fill={primary} />
          <text x="97" y="56" textAnchor="middle" fill="#fff" fontSize="5.6" fontWeight="800" fontFamily="Arial, sans-serif">7:00 PM</text>
        </g>

        {/* Spotlight Hero Card 2 */}
        <g transform="translate(8, 148)">
          <polygon points="6,0 188,0 194,6 194,48 188,54 6,54 0,48 0,6" fill="rgba(8,7,11,0.78)" stroke={primary} strokeWidth="1.5" />
          <circle cx="22" cy="17" r="6" fill="#e5e7eb" opacity="0.22" />
          <path d="M11 50 Q22 28 33 50 Z" fill="#e5e7eb" opacity="0.18" />
          <circle cx="172" cy="17" r="6" fill="#e5e7eb" opacity="0.22" />
          <path d="M161 50 Q172 28 183 50 Z" fill="#e5e7eb" opacity="0.18" />
          <circle cx="64" cy="21" r="8" fill="#181820" stroke={soft} strokeWidth="1" />
          <rect x="50" y="33" width="28" height="4" rx="1" fill="#ffffff" opacity="0.85" />
          <circle cx="130" cy="21" r="8" fill="#181820" stroke={soft} strokeWidth="1" />
          <rect x="116" y="33" width="28" height="4" rx="1" fill="#ffffff" opacity="0.85" />
          <text x="97" y="29" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="900" fontStyle="italic" fontFamily="Impact, Arial, sans-serif">VS</text>
          <polygon points="79,43 118,43 115,53 76,53" fill={primary} />
          <text x="97" y="50" textAnchor="middle" fill="#fff" fontSize="5.2" fontWeight="800" fontFamily="Arial, sans-serif">8:30 PM</text>
        </g>

        {/* Other fixtures divider brush */}
        <rect x="46" y="210" width="118" height="9" rx="2" fill={primary} opacity="0.92" />
        <text x="105" y="216.5" textAnchor="middle" fill="#fff" fontSize="5.4" fontWeight="800" letterSpacing="1" fontFamily="Arial, sans-serif">
          OTHER FIXTURES
        </text>

        {/* Angled schedule rows */}
        {[224, 239].map((rowY, idx) => (
          <g key={idx} transform={`translate(8, ${rowY})`}>
            <polygon points="4,0 194,0 190,12 0,12" fill="rgba(8,9,13,0.82)" stroke="rgba(255,255,255,0.28)" strokeWidth="0.6" />
            <polygon points="4,0 38,0 34,12 0,12" fill={primary} />
            <rect x="48" y="4.2" width="44" height="3.6" rx="1" fill="#fff" opacity="0.8" />
            <polygon points="106,0 124,0 120,12 102,12" fill="#e5e7eb" />
            <text x="113" y="8" textAnchor="middle" fill="#09090b" fontSize="5" fontWeight="900" fontFamily="Arial, sans-serif">VS</text>
            <rect x="134" y="4.2" width="44" height="3.6" rx="1" fill="#fff" opacity="0.8" />
          </g>
        ))}

        {/* Bottom 3 info chips */}
        {[16, 74, 146].map((cx, i) => (
          <polygon
            key={i}
            points={`${cx + 4},258 ${cx + (i === 1 ? 64 : 48)},258 ${cx + (i === 1 ? 60 : 44)},270 ${cx},270`}
            fill="#0b0b0f"
            stroke={primary}
            strokeWidth="0.8"
          />
        ))}

        {/* Bottom broadcast banner */}
        <polygon points="14,276 198,276 193,290 9,290" fill={primary} />
        <polygon points="15,277 104,277 100,289 11,289" fill="#08090c" />
        <text x="58" y="285" textAnchor="middle" fill="#fff" fontSize="5.5" fontWeight="800" fontFamily="Arial, sans-serif">CATCH US LIVE</text>
        <text x="148" y="285" textAnchor="middle" fill="#fff" fontSize="6" fontWeight="900" fontFamily="Arial, sans-serif">BOTSVILLE</text>
      </svg>
    );
  }

  if (template.id === 'playoff-clash-16x9') {
    const themeKey = activeTheme?.id || 'botsville-obsidian';
    const isIvory = themeKey === 'botsville-ivory';
    const isRagnarok = themeKey === 'botsville-ragnarok';
    const bg = isIvory ? '#f5f2ea' : isRagnarok ? '#0e0c1a' : '#0b0e15';
    const cardBg = '#f7f8fb';
    const titleCol = isIvory ? '#111318' : '#f7f5f0';
    const leftCol = isIvory ? '#161c29' : isRagnarok ? '#7c3aed' : '#d9960a';
    const rightCol = isRagnarok ? '#d91632' : '#c41226';
    const gold1 = '#fce07e';
    const gold2 = '#e8a000';
    const goldSub = '#9e6908';

    return (
      <svg
        viewBox="0 0 320 180"
        role="img"
        aria-label={`${template.name} layout preview`}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          borderRadius: compact ? 4 : 6,
          background: bg,
        }}
      >
        <defs>
          <linearGradient id={`pc-gold-${compact ? 'c' : 'l'}-${themeKey}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={gold1} />
            <stop offset="100%" stopColor={gold2} />
          </linearGradient>
        </defs>

        {/* Base Botsville background */}
        <rect width="320" height="180" fill={bg} />

        {/* Subtle diagonal studio planes */}
        <polygon points="40,0 100,0 40,180 -20,180" fill={isIvory ? 'rgba(18,22,32,0.045)' : 'rgba(237,187,101,0.045)'} />
        <polygon points="225,0 280,0 220,180 165,180" fill={isIvory ? 'rgba(18,22,32,0.045)' : 'rgba(237,187,101,0.045)'} />

        {/* Left Botsville Accent Slash + Gold Ribbon */}
        <polygon points="0,0 44,0 0,96" fill={leftCol} />
        <polygon points="78,0 88,0 58,68 48,68" fill={gold2} />

        {/* Right Botsville Crimson Slash + Gold Ribbon */}
        <polygon points="286,0 320,0 320,104 308,104" fill={rightCol} />
        <polygon points="264,0 274,0 242,74 232,74" fill={gold2} />

        {/* Center Top Logo + Title + Gold Sub-Ribbon */}
        <circle cx="160" cy="27" r="15" fill="#171b26" stroke={gold1} strokeWidth="1.4" />
        <text x="160" y="30" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="900" fontFamily="Arial, sans-serif">BV</text>
        <text x="160" y="55" textAnchor="middle" fill={titleCol} fontSize="9.5" fontWeight="900" fontFamily="Impact, Arial Black, sans-serif">BOTSVILLE S3</text>
        <polygon points="130,61 190,61 186,68 134,68" fill={`url(#pc-gold-${compact ? 'c' : 'l'}-${themeKey})`} />
        <text x="160" y="66.2" textAnchor="middle" fill="#111" fontSize="4" fontWeight="800" fontFamily="Arial, sans-serif">PLAYOFFS</text>

        {/* 4 Overlapping Player Cutout Silhouettes (outer behind, inner larger in front) */}
        <circle cx="34" cy="40" r="15" fill={isIvory ? '#c6ccd8' : '#3a4459'} />
        <path d="M4 134 Q34 58 64 134 Z" fill={isIvory ? '#263044' : '#252d42'} />
        <circle cx="94" cy="36" r="18" fill={isIvory ? '#b7becd' : '#4a556e'} />
        <path d="M46 136 Q94 56 142 136 Z" fill={isIvory ? '#344140' : '#2e3a42'} />
        <circle cx="286" cy="40" r="15" fill={isIvory ? '#c6ccd8' : '#3a4459'} />
        <path d="M256 134 Q286 58 316 134 Z" fill="#b88414" />
        <circle cx="226" cy="36" r="18" fill={isIvory ? '#b7becd' : '#4a556e'} />
        <path d="M178 136 Q226 56 274 136 Z" fill={isIvory ? '#4a5c66' : '#33424c'} />

        {/* 4 Floating White IGN + Colored Role Plates */}
        <rect x="4" y="79" width="44" height="8" fill="#fff" />
        <rect x="4" y="79" width="8" height="8" fill={leftCol} />
        <rect x="15" y="81.5" width="26" height="3" rx="0.8" fill="#111" opacity="0.82" />
        <rect x="102" y="98" width="44" height="8" fill="#fff" />
        <rect x="102" y="98" width="8" height="8" fill={leftCol} />
        <rect x="113" y="100.5" width="26" height="3" rx="0.8" fill="#111" opacity="0.82" />
        <rect x="174" y="99" width="44" height="8" fill="#fff" />
        <rect x="210" y="99" width="8" height="8" fill={rightCol} />
        <rect x="180" y="101.5" width="26" height="3" rx="0.8" fill="#111" opacity="0.82" />
        <rect x="272" y="79" width="44" height="8" fill="#fff" />
        <rect x="308" y="79" width="8" height="8" fill={rightCol} />
        <rect x="278" y="81.5" width="26" height="3" rx="0.8" fill="#111" opacity="0.82" />

        {/* Lower Match 1 Card */}
        <g transform="translate(10, 125)">
          <rect width="106" height="30" fill={cardBg} />
          <rect x="0" y="22.5" width="32" height="7.5" fill={leftCol} />
          <polygon points="34,0 74,0 70,30 30,30" fill={`url(#pc-gold-${compact ? 'c' : 'l'}-${themeKey})`} />
          <text x="52" y="16" textAnchor="middle" fill="#111" fontSize="7" fontWeight="900" fontFamily="Impact, Arial, sans-serif">7:00 PM</text>
          <text x="52" y="24" textAnchor="middle" fill="#111" fontSize="3.8" fontWeight="800" fontFamily="Arial, sans-serif">BEST OF 3</text>
          <rect x="74" y="22.5" width="32" height="7.5" fill={rightCol} />
          <circle cx="16" cy="11" r="7" fill="#eceef4" stroke={leftCol} strokeWidth="0.9" />
          <circle cx="90" cy="11" r="7" fill="#f4e8ea" stroke={rightCol} strokeWidth="0.9" />
        </g>

        {/* Lower Match 2 Card */}
        <g transform="translate(204, 125)">
          <rect width="106" height="30" fill={cardBg} />
          <rect x="0" y="22.5" width="32" height="7.5" fill={leftCol} />
          <polygon points="34,0 74,0 70,30 30,30" fill={`url(#pc-gold-${compact ? 'c' : 'l'}-${themeKey})`} />
          <text x="52" y="16" textAnchor="middle" fill="#111" fontSize="7" fontWeight="900" fontFamily="Impact, Arial, sans-serif">9:00 PM</text>
          <text x="52" y="24" textAnchor="middle" fill="#111" fontSize="3.8" fontWeight="800" fontFamily="Arial, sans-serif">BEST OF 3</text>
          <rect x="74" y="22.5" width="32" height="7.5" fill={rightCol} />
          <circle cx="16" cy="11" r="7" fill="#eceef4" stroke={leftCol} strokeWidth="0.9" />
          <circle cx="90" cy="11" r="7" fill="#f4e8ea" stroke={rightCol} strokeWidth="0.9" />
        </g>

        {/* Center Interlocking Gold DAY Trapezoid */}
        <polygon points="114,124 206,124 200,156 120,156" fill={`url(#pc-gold-${compact ? 'c' : 'l'}-${themeKey})`} />
        <polygon points="118.5,147 201.5,147 200,156 120,156" fill={goldSub} />
        <text x="160" y="142" textAnchor="middle" fill="#111" fontSize="15.5" fontWeight="900" fontFamily="Impact, Arial Black, sans-serif">DAY ONE</text>
        <text x="160" y="153" textAnchor="middle" fill="#111" fontSize="4.2" fontWeight="800" fontFamily="Arial, sans-serif">UPPER BRACKET QF</text>

        {/* Full-Width Gold Footer Bar with Botsville Diamond Crest */}
        <rect x="0" y="160" width="320" height="20" fill={`url(#pc-gold-${compact ? 'c' : 'l'}-${themeKey})`} />
        <text x="148" y="172" textAnchor="end" fill="#111" fontSize="6" fontWeight="900" fontFamily="Arial, sans-serif">BOTSVILLE SEASON 3</text>
        <polygon points="160,165 164,170 160,175 156,170" fill="#111" />
        <text x="172" y="172" textAnchor="start" fill="#111" fontSize="6" fontWeight="900" fontFamily="Arial, sans-serif">RAGNAROK PLAYOFFS</text>
      </svg>
    );
  }

  // Broadcast Slate (4:5 Social Feed) and fallback sleek wireframe for future templates
  const slatePalettes: Record<string, { bg1: string; bg2: string; accent: string; soft: string; card: string }> = {
    gold: { bg1: '#161b26', bg2: '#07090f', accent: '#eab64b', soft: '#fae2a6', card: '#141925' },
    crimson: { bg1: '#1d1017', bg2: '#08070b', accent: '#f43f5e', soft: '#fecdd3', card: '#1a1219' },
    emerald: { bg1: '#0e1d1a', bg2: '#060a0a', accent: '#22c55e', soft: '#bbf7d0', card: '#101d1a' },
  };
  const sp = slatePalettes[activeTheme?.id || ''] || {
    bg1: '#151923',
    bg2: '#080a10',
    accent,
    soft: '#f1f5f9',
    card: '#131722',
  };

  return (
    <svg
      viewBox="0 0 216 270"
      role="img"
      aria-label={`${template.name} layout preview`}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        borderRadius: compact ? 4 : 6,
        background: sp.bg2,
      }}
    >
      <defs>
        <linearGradient id={`slate-bg-${compact ? 'c' : 'l'}-${activeTheme?.id || 'g'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={sp.bg1} />
          <stop offset="100%" stopColor={sp.bg2} />
        </linearGradient>
        <radialGradient id={`slate-glow-${compact ? 'c' : 'l'}-${activeTheme?.id || 'g'}`} cx="50%" cy="15%" r="55%">
          <stop offset="0%" stopColor={sp.accent} stopOpacity="0.25" />
          <stop offset="100%" stopColor={sp.accent} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="216" height="270" fill={`url(#slate-bg-${compact ? 'c' : 'l'}-${activeTheme?.id || 'g'})`} />
      <rect width="216" height="270" fill={`url(#slate-glow-${compact ? 'c' : 'l'}-${activeTheme?.id || 'g'})`} />

      {/* Architectural grid */}
      {[36, 72, 108, 144, 180].map(gx => (
        <line key={gx} x1={gx} y1="0" x2={gx} y2="270" stroke="rgba(255,255,255,0.04)" strokeWidth="0.6" />
      ))}
      {[45, 90, 135, 180, 225].map(gy => (
        <line key={gy} x1="0" y1={gy} x2="216" y2={gy} stroke="rgba(255,255,255,0.04)" strokeWidth="0.6" />
      ))}

      {/* Top accent strip */}
      <rect x="0" y="0" width="216" height="3" fill={sp.accent} />

      {/* Header bar */}
      <circle cx="22" cy="19" r="8" fill={sp.card} stroke={sp.accent} strokeWidth="1" />
      <text x="22" y="21.5" textAnchor="middle" fill={sp.soft} fontSize="5.2" fontWeight="800" fontFamily="Arial, sans-serif">BV</text>
      <rect x="142" y="13" width="62" height="11" rx="3" fill={sp.card} stroke={sp.accent} strokeOpacity="0.45" strokeWidth="0.8" />
      <text x="173" y="20.5" textAnchor="middle" fill="#fff" fontSize="5" fontWeight="700" fontFamily="Arial, sans-serif">FRI 02 JAN</text>

      {/* Main title */}
      <text x="108" y="38" textAnchor="middle" fill={sp.soft} fontSize="5" fontWeight="700" letterSpacing="1.6" fontFamily="Arial, sans-serif">
        BOTSVILLE SEASON 3
      </text>
      <text x="108" y="54" textAnchor="middle" fill="#ffffff" fontSize="15.5" fontWeight="900" letterSpacing="0.4" fontFamily="Impact, Arial Black, sans-serif">
        MATCHDAY SCHEDULE
      </text>
      <rect x="78" y="60" width="60" height="1.2" fill={sp.accent} opacity="0.55" />

      {/* Featured Hero Card */}
      <g transform="translate(12, 69)">
        <rect width="192" height="60" rx="6" fill={sp.card} stroke={sp.accent} strokeOpacity="0.45" strokeWidth="1.1" />
        <rect x="64" y="6" width="64" height="8" rx="4" fill={sp.accent} fillOpacity="0.18" />
        <text x="96" y="11.5" textAnchor="middle" fill={sp.soft} fontSize="4.2" fontWeight="800" fontFamily="Arial, sans-serif">MAIN BROADCAST · BO3</text>
        <circle cx="44" cy="31" r="11" fill="#0d1018" stroke={sp.accent} strokeWidth="1.1" />
        <rect x="26" y="46" width="36" height="4" rx="1.5" fill="#fff" opacity="0.85" />
        <circle cx="148" cy="31" r="11" fill="#0d1018" stroke={sp.accent} strokeWidth="1.1" />
        <rect x="130" y="46" width="36" height="4" rx="1.5" fill="#fff" opacity="0.85" />
        <text x="96" y="33" textAnchor="middle" fill={sp.accent} fontSize="11" fontWeight="900" fontStyle="italic" fontFamily="Impact, Arial, sans-serif">VS</text>
        <rect x="78" y="40" width="36" height="11" rx="3" fill={sp.accent} />
        <text x="96" y="47.5" textAnchor="middle" fill="#0a0c10" fontSize="5.4" fontWeight="800" fontFamily="Arial, sans-serif">7:00 PM</text>
      </g>

      {/* Section label */}
      <text x="108" y="142" textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="4.5" fontWeight="700" letterSpacing="1.6" fontFamily="Arial, sans-serif">
        MORE FIXTURES
      </text>

      {/* Clean schedule rows with team logos */}
      {[148, 174, 200].map((ry, idx) => (
        <g key={idx} transform={`translate(12, ${ry})`}>
          <rect width="192" height="21" rx="4" fill={sp.card} stroke="rgba(255,255,255,0.1)" strokeWidth="0.7" />
          <rect x="0" y="0" width="3" height="21" rx="1.5" fill={idx === 0 ? sp.accent : 'rgba(255,255,255,0.22)'} />
          <text x="17" y="10" textAnchor="middle" fill={sp.soft} fontSize="4.6" fontWeight="800" fontFamily="Arial, sans-serif">8:00 PM</text>
          <text x="17" y="16" textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="3.8" fontWeight="700" fontFamily="Arial, sans-serif">BO3</text>
          <line x1="33" y1="4" x2="33" y2="17" stroke="rgba(255,255,255,0.1)" strokeWidth="0.6" />
          <circle cx="44" cy="10.5" r="5" fill="#0d1018" stroke={sp.accent} strokeWidth="0.8" />
          <rect x="53" y="8.5" width="40" height="4" rx="1.2" fill="#fff" opacity="0.82" />
          <rect x="100" y="5.5" width="14" height="10" rx="2.5" fill={sp.accent} fillOpacity="0.18" />
          <text x="107" y="12.2" textAnchor="middle" fill={sp.accent} fontSize="4.8" fontWeight="800" fontFamily="Arial, sans-serif">VS</text>
          <rect x="122" y="8.5" width="44" height="4" rx="1.2" fill="#fff" opacity="0.82" />
          <circle cx="177" cy="10.5" r="5" fill="#0d1018" stroke={sp.accent} strokeWidth="0.8" />
        </g>
      ))}

      {/* Footer bar */}
      <rect x="12" y="236" width="192" height="22" rx="3" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)" strokeWidth="0.7" />
      <text x="20" y="249" fill={sp.soft} fontSize="5.2" fontWeight="800" fontFamily="Arial, sans-serif">PLAYOFFS</text>
      <text x="108" y="249" textAnchor="middle" fill="#fff" fontSize="5.2" fontWeight="800" fontFamily="Arial, sans-serif">BOTSVILLE ESPORTS</text>
      <text x="196" y="249" textAnchor="end" fill="rgba(255,255,255,0.5)" fontSize="4.6" fontWeight="700" fontFamily="Arial, sans-serif">GMT</text>
    </svg>
  );
}
