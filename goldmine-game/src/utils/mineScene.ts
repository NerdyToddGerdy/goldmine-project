/** What the Mine Site picture shows. Read from state that is already saved; nothing new is stored. */
export interface MineSceneState {
    bucketFilled: number;
    bucketCapacity: number;
    seasonNumber: number;
    runGoldMined: number;
    seasonGoal: number;
    scoopPower: number;
    bucketUpgrades: number;
    panCapUpgrades: number;
    panSpeedUpgrades: number;
    unlockedPanning: boolean;
    unlockedTown: boolean;
    hasSluiceBox: boolean;
    hasMetalDetector: boolean;
    hasFurnace: boolean;
    hasExcavator: boolean;
    hasWashplant: boolean;
    vehicleTier: number;
    crew: number;
    miners: number;
}

const between = (n: number, max: number) => Math.min(max, Math.max(0, Math.floor(n) || 0));

export function getMineScene(s: MineSceneState) {
    const toolLevels = s.bucketUpgrades + s.panCapUpgrades + s.panSpeedUpgrades + Math.max(0, s.scoopPower - 1);
    return {
        /** 0 empty to 1 full */
        bucket: s.bucketCapacity > 0 ? Math.min(1, Math.max(0, s.bucketFilled / s.bucketCapacity)) : 0,
        /** Gold in the spoil heap: one glint for each eighth of the season goal */
        glints: s.seasonGoal > 0 ? between((s.runGoldMined / s.seasonGoal) * 8, 8) : 0,
        /** Tools leaning on the rack */
        tools: between(toolLevels, 4),
        lantern: toolLevels > 0,
        creek: s.unlockedPanning,
        signpost: s.unlockedTown,
        sluice: s.hasSluiceBox,
        detector: s.hasMetalDetector,
        furnace: s.hasFurnace,
        excavator: s.hasExcavator,
        washplant: s.hasWashplant,
        vehicle: between(s.vehicleTier, 3),
        tents: between(Math.ceil(s.crew / 2), 3),
        mineCart: s.miners > 0,
        /** The camp itself builds up season by season */
        headframe: s.seasonNumber >= 2,
        cabin: s.seasonNumber >= 3,
        waterTower: s.seasonNumber >= 4,
        street: s.seasonNumber >= 6,
    };
}

export type MineSceneFeatures = ReturnType<typeof getMineScene>;

/** The same picture in words, for screen readers. */
export function describeMineScene(f: MineSceneFeatures): string {
    const parts = [
        'a miner at the shaft entrance',
        f.headframe && 'a headframe',
        f.tents > 0 && (f.tents === 1 ? 'a crew tent' : `${f.tents} crew tents`),
        f.mineCart && 'a loaded mine cart',
        f.creek && 'a panning creek',
        f.sluice && 'a sluice box',
        f.detector && 'a metal detector',
        f.furnace && 'a furnace',
        f.excavator && 'an excavator',
        f.washplant && 'a wash plant',
        f.vehicle === 1 && 'a mule cart',
        f.vehicle === 2 && 'a steam wagon',
        f.vehicle === 3 && 'a motor truck',
        f.signpost && 'a signpost to town',
        f.cabin && 'a log cabin',
        f.waterTower && 'a water tower',
        f.street && 'a row of storefronts',
    ].filter(Boolean);
    return `Your claim: ${parts.join(', ')}.`;
}
