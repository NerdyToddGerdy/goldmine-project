import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    gameStore, FIXED_DT_MS, getTravelDurationTicks, getCarryCapacity, getDriverCapacity, loadCargo,
    makeCommonEmployee, CARGO_UPGRADE_COSTS, FLAKES_HAUL_FEE, GOLD_BAR_CERTIFIED_BONUS,
} from '../src/store/gameStore';
import { migrateToLatest, defaultSaveV43, SCHEMA_VERSION, STORAGE_KEY } from '../src/store/schema';

// The store picks up its storage when it is first imported, so this has to exist before the import
const { stored, storage } = vi.hoisted(() => {
    const stored: Record<string, string> = {};
    const storage = {
        getItem: (k: string) => stored[k] ?? null,
        setItem: (k: string, v: string) => { stored[k] = v; },
        removeItem: (k: string) => { delete stored[k]; },
    };
    Object.assign(globalThis, { window: { localStorage: storage } });
    return { stored, storage };
});

beforeEach(() => {
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('document', { documentElement: { classList: { add: vi.fn(), remove: vi.fn() } } });
    gameStore.getState().hardResetSave();
});

afterEach(() => { vi.unstubAllGlobals(); });

const run = (ticks: number) => gameStore.getState().stepSimulation(FIXED_DT_MS * (ticks + 0.5));
const s = () => gameStore.getState();
const driver = () => ({ ...makeCommonEmployee(), assignedRole: 'driver' as const });

/** Every ounce of panned gold, wherever it is (certified bars counted before their bonus). */
const held = () => s().goldAtMine + s().goldBarsAtMine + s().goldBarsCertified + s().goldBars
    + s().driverCarryingFlakes + s().driverCarryingBars + s().furnaceFilled + s().furnaceBars;

function tripToTown() {
    gameStore.setState({ location: 'mine' });
    s().startTravel('town');
    run(getTravelDurationTicks(s().vehicleTier));
}

describe('carry capacity', () => {
    it('grows with each vehicle and each cargo upgrade', () => {
        expect([0, 1, 2, 3].map(t => getCarryCapacity(t, 0))).toEqual([100, 250, 750, 2000]);
        expect([0, 1, 2, 3].map(u => getCarryCapacity(0, u))).toEqual([100, 150, 200, 300]);
    });

    it('loads certified bars, then bars, then flakes', () => {
        expect(loadCargo(50, 20, 40, 10)).toEqual({ certified: 20, bars: 30, flakes: 0 });
        expect(loadCargo(50, 0, 5, 100)).toEqual({ certified: 0, bars: 5, flakes: 45 });
    });

    it('sells one load and leaves the rest at the mine', () => {
        gameStore.setState({ goldAtMine: 240 });
        tripToTown();
        expect(s().gold).toBeCloseTo(100);
        expect(s().runGoldMined).toBeCloseTo(100);
        expect(s().goldAtMine).toBeCloseTo(140);
        tripToTown();
        tripToTown();
        expect(s().gold).toBeCloseTo(240);
        expect(s().goldAtMine).toBe(0);
    });

    it('shares one load between certified bars, bars and flakes without losing any', () => {
        gameStore.setState({ goldBarsCertified: 60, goldBarsAtMine: 60, goldAtMine: 60 });
        tripToTown();
        expect(s().gold).toBeCloseTo(60 * GOLD_BAR_CERTIFIED_BONUS);
        expect(s().goldBars).toBeCloseTo(40);
        expect(s().goldBarsCertified).toBe(0);
        expect(s().goldBarsAtMine).toBeCloseTo(20);
        expect(s().goldAtMine).toBeCloseTo(60);
    });

    it('keeps bars certified on the very tick the player arrives', () => {
        // tick 480 is a certification tick, and a Mule Cart trip is 480 ticks
        const certifier = { ...makeCommonEmployee(), assignedRole: 'certifier' as const };
        gameStore.setState({
            hasFurnace: true, employees: [certifier], vehicleTier: 1, gold: 100, goldBarsAtMine: 20, tickCount: 1,
            npcLevels: { ...s().npcLevels, assayer: 2 },
            storyNPCs: { ...s().storyNPCs, assayerArrived: true },
            isTraveling: true, travelDestination: 'town', travelProgress: getTravelDurationTicks(1) - 1,
        });
        gameStore.setState({ tickCount: 120 }); // 120 / power 1 = the certification cycle
        run(1);
        expect(s().gold).toBeCloseTo(100 - 25 + 20 * GOLD_BAR_CERTIFIED_BONUS);
        expect(held()).toBe(0);
    });

    it('buys cargo upgrades up to three', () => {
        gameStore.setState({ gold: 5000 });
        expect([1, 2, 3, 4].map(() => s().buyCargoUpgrade())).toEqual([true, true, true, false]);
        expect(s().gold).toBe(5000 - CARGO_UPGRADE_COSTS.reduce((a, b) => a + b, 0));
        gameStore.setState({ cargoUpgrades: 0, gold: 99 });
        expect(s().buyCargoUpgrade()).toBe(false);
    });

    it('holds the driver to the vehicle limit, which strong crews reach', () => {
        expect(getDriverCapacity(1, 0, 0)).toBe(18);
        expect(getDriverCapacity(20, 0, 0)).toBe(100);
        expect(getDriverCapacity(20, 1, 0)).toBe(170);
    });
});

describe('gold is never lost or duplicated', () => {
    it('keeps the driver load when a faster vehicle is bought mid-trip', () => {
        gameStore.setState({ employees: [driver()], goldAtMine: 18, gold: 150 });
        run(600); // on foot: 900 ticks to town
        expect(s().driverCarryingFlakes).toBeCloseTo(18);
        expect(s().buyVehicle(1)).toBe(true); // Mule Cart: 480 ticks
        run(1);
        expect(s().gold).toBeCloseTo(18 * (1 - FLAKES_HAUL_FEE));
        expect(held()).toBe(0);
    });

    it('adds up over many trips with the driver and the player both hauling', () => {
        gameStore.setState({ employees: [driver()], goldAtMine: 333, goldBarsAtMine: 77 });
        let driverFees = 0;
        for (let i = 0; i < 12; i++) {
            gameStore.setState({ location: 'mine' });
            s().startTravel('town');
            for (let t = 0; t < getTravelDurationTicks(0); t++) {
                const flakes = s().driverCarryingFlakes;
                run(1);
                if (flakes > 0 && s().driverCarryingFlakes === 0) driverFees += flakes * FLAKES_HAUL_FEE;
            }
        }
        expect(s().gold + held() + driverFees).toBeCloseTo(410, 6);
    });

    it('survives a reload in the middle of a trip', async () => {
        gameStore.setState({ employees: [driver()], goldAtMine: 120, cargoUpgrades: 2 });
        s().startTravel('town');
        run(100);
        const saved = stored[STORAGE_KEY];
        gameStore.setState({ goldAtMine: 0, cargoUpgrades: 0, driverCarryingFlakes: 0 });
        stored[STORAGE_KEY] = saved;
        await gameStore.persist.rehydrate();
        expect(s().isTraveling).toBe(false);
        expect(s().cargoUpgrades).toBe(2);
        expect(s().goldAtMine).toBeCloseTo(120);
        expect(held()).toBeCloseTo(120);
        expect(s().gold).toBe(0);
    });

    it('survives export and import in the middle of a trip', () => {
        gameStore.setState({ employees: [driver()], goldAtMine: 120, cargoUpgrades: 3 });
        s().startTravel('town');
        run(100);
        const json = s().exportSave();
        s().importSave(json);
        expect(s().isTraveling).toBe(false);
        expect(s().cargoUpgrades).toBe(3);
        expect(held()).toBeCloseTo(120);
        run(getTravelDurationTicks(0));
        expect(s().gold + held()).toBeGreaterThan(116); // only the driver's fee is gone
        expect(s().gold + held()).toBeLessThanOrEqual(120);
    });

    it('catches up a long stretch of time without creating gold', () => {
        // The game has no offline progress; this is the largest catch-up it can be asked for
        gameStore.setState({ employees: [driver()], goldAtMine: 1000 });
        run(60 * 60 * 2);
        expect(s().gold / (1 - FLAKES_HAUL_FEE) + held()).toBeCloseTo(1000, 6);
    });

    it('starts a new season with no cargo upgrades and nothing carried over twice', () => {
        gameStore.setState({ goldAtMine: 80, cargoUpgrades: 2, employees: [driver()] });
        run(10);
        s().selectCommission(null);
        expect(s().cargoUpgrades).toBe(0);
        expect(s().goldAtMine).toBe(0);
        expect(s().driverCarryingFlakes).toBe(0);
        expect(s().gold).toBe(0);
    });
});

describe('v43 migration', () => {
    it('gives an old save no upgrades and keeps all its gold', () => {
        const { cargoUpgrades: _, ...old } = defaultSaveV43();
        const out = migrateToLatest({ ...old, version: 42, gold: 900, goldAtMine: 5000, vehicleTier: 2 }, 42);
        expect(out).toMatchObject({ version: SCHEMA_VERSION, cargoUpgrades: 0, gold: 900, goldAtMine: 5000, vehicleTier: 2 });
    });

    it('cleans a tampered cargo level', () => {
        const level = (v: unknown) => migrateToLatest({ ...defaultSaveV43(), cargoUpgrades: v }, 43).cargoUpgrades;
        expect([99, -3, 1.7, '2', null, NaN].map(level)).toEqual([3, 0, 1, 0, 0, 0]);
    });
});

describe('an old save in the browser', () => {
    it('loads with its gold and no upgrades', async () => {
        const { cargoUpgrades: _, ...old } = defaultSaveV43();
        stored[STORAGE_KEY] = JSON.stringify({ state: { ...old, version: 42, gold: 12, goldAtMine: 900 }, version: 42 });
        await gameStore.persist.rehydrate();
        expect(s()).toMatchObject({ gold: 12, goldAtMine: 900, cargoUpgrades: 0 });
    });
});
