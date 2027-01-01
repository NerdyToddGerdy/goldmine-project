import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './iconNames';

/** Labels and game data mark things with an emoji; on screen each becomes the game's own drawn icon. */
const ICON_FOR: Record<string, IconName> = {
    '🏪': 'town', '🏘': 'town', '🍺': 'mug', '⚖': 'scales', '🔨': 'hammer', '⚒': 'hammer', '⛏': 'pick',
    '🔧': 'wrench', '🛠': 'wrench', '📦': 'crate', '🥘': 'pan', '🍳': 'pan', '🪣': 'bucket', '⚡': 'sparkle',
    '⚙': 'gear', '🚿': 'drop', '⚗': 'flame', '🌋': 'flame', '🔍': 'search', '🚜': 'excavator', '🏭': 'plant',
    '🔒': 'lock', '🚶': 'walk', '🐴': 'wagon', '🚂': 'cart', '🚛': 'truck', '🚗': 'wagon', '🧱': 'bars',
    '🥇': 'bars', '⛽': 'fuel', '⚠': 'warning', '✅': 'check', '❌': 'cross', '🏗': 'hat', '👷': 'hat',
    '👥': 'hat', '📋': 'scroll', '📌': 'go', '🧑‍🔬': 'spyglass', '💰': 'nugget', '✨': 'sparkle', '⭐': 'sparkle',
    '❄': 'snowflake', '⛰': 'mountain', '⬆': 'up', '🔄': 'back', '⛺': 'tent', '🏕': 'tent',
    '🏚': 'town', '🏠': 'town', '🏡': 'town', '🏙': 'town', '🌆': 'town',
};
const MARK = new RegExp(`(${Object.keys(ICON_FOR).sort((a, b) => b.length - a.length).join('|')})\\uFE0F?`, 'u');

export function IconText({ text }: { text: string }): ReactNode {
    return text.split(MARK).map((part, i) => {
        const name = ICON_FOR[part];
        return name ? <Icon key={i} name={name} /> : part;
    });
}
