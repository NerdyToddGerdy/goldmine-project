import type { ReactNode } from 'react';
import type { IconName } from './iconNames';

/*
 * The game's own icon set, drawn like woodcut poster marks: 24×24, heavy strokes,
 * solid fills, and one ink (currentColor) so each icon follows the text around it.
 */
const solid = { fill: 'currentColor' };

const PATHS: Record<IconName, ReactNode> = {
    pick: <><path d="M3 9C8 3 16 3 21 9l-1.5 1C15 7 9 7 4.5 10z" {...solid} /><path d="M12 7v14" strokeWidth="3" /></>,
    shovel: <><path d="M12 3v11M9 3h6" /><path d="M7 13h10v4l-5 5-5-5z" {...solid} /></>,
    gear: <><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="1.500" {...solid} /><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3" /></>,
    tent: <><path d="M12 5 2 20h20z" /><path d="m12 11-4 9h8z" {...solid} /><path d="m10 2 4 6M14 2l-4 6" /></>,
    wrench: <path d="M14 4a5 5 0 0 0-5 6.500L3 16.500V21h4.500l6-6A5 5 0 0 0 20 9l-3 3-5-5z" {...solid} />,
    nugget: <><path d="M4 15 7 8l6-3 6 4 1 7-6 4H8z" {...solid} /><path d="M9 10.500 12 9" stroke="var(--fw-parchment)" /></>,
    bars: <><path d="M2 20l2-6h6l2 6zM12 20l2-6h6l2 6zM7 12l2-6h6l2 6z" {...solid} /></>,
    mountain: <><path d="M2 20 9 6l4 7 3-4 6 11z" {...solid} /></>,
    snowflake: <path d="M12 2v20M3.500 7l17 10M3.500 17l17-10M9 3l3 3 3-3M9 21l3-3 3 3" />,
    walk: <><circle cx="13" cy="4.500" r="2" {...solid} /><path d="m12 8-1 7 4 3 1 4M11 15l-3 7M12 9l5 4M12 9l-5 2-1 4" /></>,
    cart: <><path d="M3 7h14l-2 8H6zM17 8l4-2" /><circle cx="8" cy="19" r="2.500" /><circle cx="15" cy="19" r="2.500" /></>,
    wagon: <><path d="M3 16V9h9V5h7v11zM6 9V4M4 3h4" /><circle cx="7" cy="18" r="3" /><circle cx="17" cy="19" r="2" /></>,
    truck: <><path d="M2 6h12v11H2z" {...solid} /><path d="M14 10h5l3 4v3h-8" /><circle cx="6" cy="18" r="2.500" /><circle cx="17" cy="18" r="2.500" /></>,
    town: <><path d="M3 21V9h4V6h10v3h4v12z" /><path d="M10 21v-5h4v5M7 12h2M15 12h2" /></>,
    search: <><circle cx="10" cy="10" r="6.500" /><path d="m15 15 6 6" strokeWidth="3.500" /></>,
    sparkle: <><path d="M10 3c1 5 2 6 7 7-5 1-6 2-7 7-1-5-2-6-7-7 5-1 6-2 7-7z" {...solid} /><path d="M18 14v7M14.500 17.500h7" /></>,
    hat: <><path d="M7 15 8 7q2-3 4 0 2-3 4 0l1 8z" {...solid} /><path d="M2 15q10 7 20 0" /></>,
    go: <path d="M3 12h16M13 5l7 7-7 7" />,
    back: <path d="M21 12H5M11 5l-7 7 7 7" />,
    bucket: <><path d="M4 9h16l-2 12H6z" /><path d="M5 9a7 6 0 0 1 14 0M5.500 14h13" /></>,
    dirt: <><path d="M2 20q4-1 6-7 3-6 6-1 3 1 4 4t4 4z" {...solid} /><path d="M6 7h.1M13 5h.1M18 9h.1" strokeWidth="3" /></>,
    fuel: <><path d="M4 21V4h10v17M2 21h14M6 7h6v4H6z" /><path d="M14 10h3v7a2 2 0 0 0 4 0V8l-3-3" /></>,
    excavator: <><path d="M3 12h8v5H3zM5 12V7h4l2 5" /><path d="M11 13l5-8 4 6" /><path d="M18 10h4l-1 5z" {...solid} /><rect x="2" y="17" width="12" height="4" rx="2" /></>,
    plant: <><path d="M3 21V11l6 3v-3l6 3V4h5v17z" {...solid} /></>,
    drop: <><path d="M9 3c3 5 5 7 5 10a5 5 0 0 1-10 0c0-3 2-5 5-10z" {...solid} /><path d="M18 5c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6zM3 21h18" /></>,
    sprig: <><path d="M12 22V9" /><path d="M12 10C7 10 5 7 5 3c5 0 7 2 7 7zM12 16c0-5 2-7 7-7 0 5-3 7-7 7z" {...solid} /></>,
    pan: <><path d="M2 10h20l-4 8H6z" /><path d="M8 14h.1M12 15h.1M15 13h.1" strokeWidth="3" /></>,
    flame: <path d="M13 2c1 5 6 7 6 13a7 7 0 0 1-14 0c0-3 2-5 3-7 0 2 1 3 2 3 2-3 1-6 3-9z" {...solid} />,
    up: <path d="M12 21V5M5 11l7-7 7 7" />,
    down: <path d="M12 3v16M5 13l7 7 7-7" />,
    sun: <><circle cx="12" cy="12" r="4.500" {...solid} /><path d="M12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M20 4l-2 2M6 18l-2 2" /></>,
    moon: <path d="M16 3a9.500 9.500 0 1 0 5 13A8 8 0 0 1 16 3z" {...solid} />,
    mug: <><path d="M4 8h12v13H4z" /><path d="M16 11h5v7h-5M8 12v5M12 12v5" /><path d="M3 8q0-5 4-4 3-3 6 0 4-1 4 4z" {...solid} /></>,
    hammer: <><path d="M4 4h12l4 3-4 3H4z" {...solid} /><path d="M10 10v12" strokeWidth="3" /></>,
    crate: <><path d="M3 5h18v15H3zM3 10h18M3 15h18" /><path d="M7 5v15M17 5v15" /></>,
    lock: <><path d="M4 11h16v10H4z" {...solid} /><path d="M7 11V8a5 5 0 0 1 10 0v3" /></>,
    stop: <path d="M6 6h12v12H6z" {...solid} />,
    play: <path d="M7 4 20 12 7 20z" {...solid} />,
    scales: <path d="M12 3v18M7 21h10M4 6h16M5 6l-3 7h6zM19 6l-3 7h6z" />,
    spyglass: <><path d="m3 17 11-9 3 4-12 8z" {...solid} /><path d="m14 7 5-4 3 4-5 4" /></>,
    check: <path d="m4 13 5 5L20 6" strokeWidth="3" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7h.1" strokeWidth="3" /></>,
    warning: <><path d="M12 3 2 21h20z" /><path d="M12 10v5M12 18h.1" strokeWidth="2.500" /></>,
    cross: <path d="M5 5l14 14M19 5 5 19" strokeWidth="3" />,
    scroll: <><path d="M6 3h13v15a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-1h10v1a3 3 0 0 0 6 0M6 3v14" /><path d="M9 8h7M9 12h7" /></>,
};

/** Decorative: the words beside an icon carry its meaning. */
export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
    return (
        <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`inline-block shrink-0 w-[1.25em] h-[1.25em] align-[-0.25em] ${className}`}
        >
            {PATHS[name]}
        </svg>
    );
}
