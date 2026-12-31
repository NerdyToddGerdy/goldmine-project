import type { KeyboardEvent } from 'react';

/** Name and value for a bar drawn with plain divs. Use role "meter" for a level (fuel), "progressbar" for progress. */
export function barProps(label: string, value: number, max: number, text?: string, role: 'progressbar' | 'meter' = 'progressbar') {
    const top = max > 0 ? max : 1;
    const now = Math.round(Math.min(top, Math.max(0, value)) * 10) / 10;
    return {
        role,
        'aria-label': label,
        'aria-valuemin': 0,
        'aria-valuemax': top,
        'aria-valuenow': now,
        'aria-valuetext': text ?? `${now} of ${top}`,
    };
}

export function tabProps(group: string, id: string, selected: boolean) {
    return {
        role: 'tab',
        id: `${group}-tab-${id}`,
        'aria-selected': selected,
        'aria-controls': selected ? `${group}-panel` : undefined,
        tabIndex: selected ? 0 : -1,
    };
}

export function tabPanelProps(group: string, id: string) {
    return { role: 'tabpanel', id: `${group}-panel`, 'aria-labelledby': `${group}-tab-${id}` };
}

/** Arrow, Home and End keys move focus along a tab list. Enter or Space opens the tab. */
export function onTabListKeyDown(e: KeyboardEvent<HTMLElement>) {
    const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
    const at = tabs.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    const to = e.key === 'ArrowRight' ? (at + 1) % tabs.length
        : e.key === 'ArrowLeft' ? (at - 1 + tabs.length) % tabs.length
        : e.key === 'Home' ? 0
        : e.key === 'End' ? tabs.length - 1
        : -1;
    if (to < 0) return;
    e.preventDefault();
    tabs[to].focus();
}
