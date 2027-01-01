import { describe, it, expect } from 'vitest';
import { describeMineScene, getMineScene, type MineSceneState } from '../src/utils/mineScene';

const fresh: MineSceneState = {
    bucketFilled: 0, bucketCapacity: 10, seasonNumber: 1, runGoldMined: 0, seasonGoal: 100,
    scoopPower: 1, bucketUpgrades: 0, panCapUpgrades: 0, panSpeedUpgrades: 0,
    unlockedPanning: false, unlockedTown: false, hasSluiceBox: false, hasMetalDetector: false,
    hasFurnace: false, hasExcavator: false, hasWashplant: false, vehicleTier: 0, crew: 0, miners: 0,
};

describe('getMineScene', () => {
    it('starts as a bare claim', () => {
        const f = getMineScene(fresh);
        expect(Object.values(f).filter(Boolean)).toEqual([]);
        expect(describeMineScene(f)).toBe('Your claim: a miner at the shaft entrance.');
    });

    it('grows with upgrades, crew and seasons', () => {
        const f = getMineScene({
            ...fresh, scoopPower: 2, bucketUpgrades: 1, hasSluiceBox: true, vehicleTier: 2,
            crew: 3, miners: 1, seasonNumber: 4, runGoldMined: 400, seasonGoal: 800,
        });
        expect(f).toMatchObject({
            tools: 2, lantern: true, sluice: true, vehicle: 2, tents: 2, mineCart: true,
            headframe: true, cabin: true, waterTower: true, street: false, glints: 4,
        });
        expect(describeMineScene(f)).toContain('a steam wagon');
    });

    it('stays within what can be drawn', () => {
        const f = getMineScene({
            ...fresh, bucketFilled: 99, runGoldMined: 1e9, bucketUpgrades: 3, panCapUpgrades: 3,
            vehicleTier: 9, crew: 100, seasonGoal: 100,
        });
        expect(f).toMatchObject({ bucket: 1, glints: 8, tools: 4, vehicle: 3, tents: 3 });
    });

    it('copes with zero capacity and goal', () => {
        expect(getMineScene({ ...fresh, bucketCapacity: 0, seasonGoal: 0 })).toMatchObject({ bucket: 0, glints: 0 });
    });
});
