import { useId } from 'react';
import type { Category, Tier } from '@/domain/types';
import styles from './skill-badge.module.css';

function Basketball({ x, y, radius }: { x: number; y: number; radius: number }) {
  return <g transform={`translate(${x} ${y}) scale(${radius / 12})`}>
    <circle r="12" fill="currentColor" stroke="none" />
    <path d="M-12 0h24M-8-9c8 4 8 14 0 18M8-9c-8 4-8 14 0 18"
      stroke="var(--badge-ink)" strokeWidth="1.8" />
  </g>;
}

const symbols = {
  'ball-handling': <path d="M27 35h11l24 28h11m-7-7 7 7-7 7M27 63h11l7-8m10-12 7-8h11m-7-7 7 7-7 7" />,
  shooting: <g transform="translate(4 6) scale(.92)">
    <path d="M24 70q8-30 26-37M21 53q3-9 8-14" />
    <Basketball x={65} y={29} radius={11} />
    <path d="M52 72V56m12 16V48" />
  </g>,
  finishing: <>
    <path d="M31 54h-5V29h48v25h-5" />
    <path d="M43 43v-5h14v5M36 53l7 15h14l7-15M44 56l10 12m2-12-10 12" strokeWidth="3.5" />
    <ellipse cx="50" cy="51" rx="16" ry="3.5" fill="var(--badge-ink)" strokeWidth="3.5" />
  </>,
};

const starPoints = Array.from({ length: 10 }, (_, index) => {
  const angle = -Math.PI / 2 + index * Math.PI / 5;
  const radius = index % 2 ? 27.5 : 55;
  return `${(64 + Math.cos(angle) * radius).toFixed(2)},${(62 + Math.sin(angle) * radius).toFixed(2)}`;
}).join(' ');

export function SkillBadge({ category, tier, size = 96, earned = true }: {
  category?: Category;
  tier: Tier;
  size?: number;
  earned?: boolean;
}) {
  const id = useId();
  return <svg className={styles.badge} data-tier={tier} data-category={category} data-earned={earned} data-artwork="ttg-pro-stars"
    width={size} height={size} viewBox="0 0 128 128" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-metal`} x1=".2" y1="0" x2=".8" y2="1">
        <stop stopColor="var(--medal-light)" />
        <stop offset=".32" stopColor="var(--medal-mid)" />
        <stop offset=".62" stopColor="var(--medal-dark)" />
        <stop offset=".84" stopColor="var(--medal-mid)" />
        <stop offset="1" stopColor="var(--medal-light)" />
      </linearGradient>
    </defs>
    <polygon points={starPoints} fill={`url(#${id}-metal)`} stroke="var(--medal-light)" strokeWidth="2" strokeLinejoin="round" />
    {category && <g transform="translate(22 21.5) scale(.84)" color="var(--medal-glyph)"
      fill="none" stroke="currentColor" strokeWidth="4.7" strokeLinecap="round" strokeLinejoin="round">
      {symbols[category]}
    </g>}
  </svg>;
}
