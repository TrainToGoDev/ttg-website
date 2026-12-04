export function Icon({ name = 'arrow', size = 20 }: { name?: 'arrow' | 'ball' | 'hand' | 'hoop' | 'shot' | 'target' | 'chart' | 'lock' | 'check' | 'users'; size?: number }) {
  const paths = {
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    ball: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c8 3 8 10 0 12.8M18.4 5.6c-8 3-8 10 0 12.8"/></>,
    hand: <><path d="M8 21c-1.5-1-2.5-2.4-3.4-4l-1.8-3a1.5 1.5 0 0 1 2.5-1.7L8 15V6a1.5 1.5 0 0 1 3 0V4a1.5 1.5 0 0 1 3 0v2a1.5 1.5 0 0 1 3 0v3a1.5 1.5 0 0 1 3 0v6c0 3.5-2 6-5 6H8Z"/><path d="M11 6v5m3-5v5m3-2v4"/></>,
    hoop: <path d="M6 12H4V4h16v8h-2M9 12V8h6v4M6 13h12l-3 7H9l-3-7m4 0 2 7 2-7" />,
    shot: <><circle cx="17" cy="7" r="4"/><path d="M4 20c1-5 3.5-9 8-11M8 20c.4-1.9 1.2-3.7 2.5-5.3M13 7h8m-4-4c-2 2-2 6 0 8"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    chart: <path d="M4 3v17h17M8 15l4-5 4 2 5-7"/>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    users: <><circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M18 13a5 5 0 0 1 3 5v3"/></>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
