// =============================================
// Issue 2: Zustand store + game tick; pause/resume
// Project: goldmine-game (Vite + React + TS + Tailwind)
// =============================================
// This patch introduces a central Zustand store for game state
// and a fixed-step game loop with pause/resume controls.
// Files included below with full contents.
// ---------------------------------------------


// FILE: src/store/gameStore.ts
//----------------------------------------------

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { devtools, persist, createJSONStorage } from "zustand/middleware";
import {defaultSaveV43, type LatestSave, MAX_CARGO_UPGRADES, migrateToLatest, SCHEMA_VERSION, STORAGE_KEY} from "./schema"
import type { Employee, Role, Rarity, RoleSlots, StoryNPCState, NPCId } from './schema';
export { makeCommonEmployee } from './schema';
export type { Employee, Role, NPCId } from './schema';
export { getCommissionCost, getCommissionOptions, NPC_COMMISSION_BASE } from './schema';
export type { NPCId as NPCIdType } from './schema';

// Fixed simulation step (ms). 60 FPS -> ~16.666..., we use 16.6667.
export const FIXED_DT_MS = 1000 / 60;

// Bucket capacity for manual scooping (base value)
export const BUCKET_CAPACITY = 10;

// Pan/Sluice capacity for processing (base value)
export const PAN_CAPACITY = 20;

// Dynamic capacity helpers — use these wherever state is available
export function getEffectiveBucketCapacity(bucketUpgradesTotal: number): number {
    return BUCKET_CAPACITY + 5 * bucketUpgradesTotal;
}
export function getEffectivePanCapacity(panCapUpgradesTotal: number): number {
    return PAN_CAPACITY + 10 * panCapUpgradesTotal;
}
// Manual pan click: base 1 unit, +0.5 per panSpeed level
export function getEffectivePanClickAmount(panSpeedUpgradesTotal: number): number {
    return 1 + 0.5 * panSpeedUpgradesTotal;
}

// Money-purchasable gear upgrade costs (3 levels each, resets on prestige)
export const BUCKET_UPGRADE_COSTS = [15, 55, 175] as const;
export const PAN_CAP_UPGRADE_COSTS = [15, 55, 175] as const;
export const PAN_SPEED_UPGRADE_COSTS = [8, 30, 100] as const;
export const MAX_GEAR_UPGRADE_LEVEL = 3;

export function getEffectiveMaxToolTier(smithLevel: number): number {
    return Math.min(MAX_TOOL_TIER, smithLevel + 1);
}
export function getEffectiveMaxGearLevel(smithLevel: number): number {
    return Math.min(MAX_GEAR_UPGRADE_LEVEL, smithLevel);
}

// Season goal (oz of gold mined to unlock winter commission) — doubles each season
export function getSeasonGoal(seasonNumber: number): number {
    return Math.round(100 * Math.pow(2, seasonNumber - 1));
}

const SETTLEMENT_STAGES = [
    { emoji: '🏕️', name: 'Camp' },
    { emoji: '⛺', name: 'Outpost' },
    { emoji: '🏚️', name: 'Shantytown' },
    { emoji: '🏠', name: 'Settlement' },
    { emoji: '🏘️', name: 'Hamlet' },
    { emoji: '🏡', name: 'Village' },
    { emoji: '🏗️', name: 'Boom Town' },
    { emoji: '🏘️', name: 'Township' },
    { emoji: '🏙️', name: 'Town' },
    { emoji: '🌆', name: 'City' },
] as const;

export function getSettlementStage(seasonNumber: number): { emoji: string; name: string } {
    const idx = Math.min(Math.max(0, (seasonNumber ?? 1) - 1), SETTLEMENT_STAGES.length - 1);
    return SETTLEMENT_STAGES[idx];
}

// Sluice box mechanic: dirt → paydirt conversion
export const SLUICE_CONVERSION_RATIO = 0.65;  // 10 dirt → 6.5 paydirt (35% mass loss)
export const PAYDIRT_YIELD_MULTIPLIER = 2.5;  // each paydirt unit yields 2.5× more gold; net: 0.65 × 2.5 = 1.625×
export const SLUICE_DRAIN_RATE = 3;           // units of dirt drained from sluice box per second (base rate)

export const RICH_CONVERSION_RATIO = 0.85;  // rich dirt: 85% → paydirt (vs 65% normal)
export const MOTHERLODE_CHANCE = 0.20;      // 20% chance of 3× patch capacity
export const DETECTOR_SPOTS_PER_SEC = 0.5;  // auto-detect progress per second per worker
export const DETECT_PROGRESS_PER_CLICK = 1; // base progress added per manual detect click
export const DETECT_TARGET_MIN = 5;         // min clicks to discover a patch
export const DETECT_TARGET_MAX = 15;        // max clicks to discover a patch
export const PATCH_CAPACITY_MIN = 5;        // min rich dirt units per discovered patch
export const PATCH_CAPACITY_MAX = 15;       // max rich dirt units per discovered patch

export type ToastType = 'success' | 'info' | 'warning' | 'error';

export interface Toast {
    id: number;
    message: string;
    type: ToastType;
}

let _toastId = 0;

export interface FloatingNumber {
    id: number;
    resource: 'gold';
    amount: number;
}
let _floatId = 0;

export type GameState = {
    // Core meta
    isPaused: boolean
    tickCount: number // how many fixed ticks have run since start/reset
    timeScale: number // 1 = normal speed, can be tuned later
    location: 'mine' | 'town' // current location

    // Manual action state
    bucketFilled: number // how much dirt is in the bucket (0 to BUCKET_CAPACITY)
    panFilled: number // how much dirt/paydirt is in the pan (0 to PAN_CAPACITY)
    sluiceBoxFilled: number // dirt currently draining through the sluice box
    minersMossFilled: number // concentrated paydirt caught by the miner's moss
    mossLockedForFill: boolean // true after moss fills up; sluice can't refill until moss is fully emptied

    // Resources
    dirt: number // raw dirt from scooping
    paydirt: number // dirt that potentially contains gold
    gold: number // refined gold — also the spendable currency
    goldAtMine: number // gold earned at mine, undelivered and unspendable until brought to town

    // Employees (new v29 system)
    employees: Employee[]
    roleSlots: RoleSlots
    storyNPCs: StoryNPCState
    seasonNumber: number
    npcsRetained: number
    draftPool: Employee[]
    draftPoolRefreshCost: number

    // Legacy cart count (auto-travel upgrades)
    carts: number // auto-travel upgrades

    // Equipment (owned/unlocked) - now prerequisites for workers
    hasSluiceBox: boolean // unlocks sluice workers
    hasFurnace: boolean // unlocks furnace workers

    // Manual action power
    scoopPower: number // dirt per manual scoop
    sluicePower: number // paydirt per manual sluice
    panPower: number // gold per manual pan

    // Equipment gear levels (improve worker effectiveness)
    sluiceGear: number // improves sluice worker bonus
    furnaceGear: number // improves furnace worker bonus

    // Unlock flags
    unlockedPanning: boolean
    unlockedTown: boolean

    // Season / commission system
    runGoldMined: number  // cumulative gold extracted this season (resets on commission)
    npcLevels: Record<NPCId, number>  // commission level per NPC (0 = not yet arrived)
    pendingCommission: NPCId | null   // NPC commissioned this winter (shown in spring banner)

    // Gear upgrades (persisted, reset on commission)
    bucketUpgrades: number   // 0-3: +5 bucket capacity per level
    panCapUpgrades: number   // 0-3: +10 pan capacity per level
    panSpeedUpgrades: number // 0-3: +0.5 pan click amount per level

    // Travel mechanic (persisted)
    vehicleTier: number  // 0=on foot, 1=mule cart, 2=steam wagon, 3=motor truck
    cargoUpgrades: number // 0–3, raises carry capacity

    // Travel state (transient, not persisted)
    isTraveling: boolean
    travelProgress: number       // ticks elapsed of current travel
    travelDestination: 'mine' | 'town'
    driverTripTicks: number      // driver's position in round-trip cycle

    // Metal detector
    richDirtInBucket: number     // portion of bucket fill that came from high-yield patch
    richDirtInSluice: number     // portion of sluice contents that is rich dirt
    hasMetalDetector: boolean
    hasMotherlode: boolean
    detectProgress: number       // current click progress toward finding a patch (0..detectTarget)
    detectTarget: number         // randomized target clicks for current search (0 = no search started)
    patchActive: boolean         // true when a patch is discovered and has remaining rich dirt
    patchRemaining: number       // rich dirt units left in the active patch
    patchCapacity: number        // total capacity when patch was discovered (for progress display)

    // Furnace active smelting (persisted)
    furnaceFilled: number     // oz of gold flakes currently loaded in furnace
    furnaceRunning: boolean   // switch state — smelting is active
    furnaceBars: number       // bars produced inside furnace, not yet collected
    goldBarsAtMine: number    // bars at the mine (furnace output, undelivered)
    goldBars: number          // bars at town (delivered via travel or driver, manually sellable)

    // Driver carrier (persisted)
    driverCarryingFlakes: number // oz of raw flakes currently in transit
    driverCarryingBars: number   // oz of gold bars currently in transit
    goldBarsCertified: number    // bars certified by Assayer (collect at 1.2× gold bonus)

    // Engine-powered machinery (v1.29) + trader fuel runs (v1.31)
    hasExcavator: boolean     // mining rate ×3 while fueled
    hasWashplant: boolean     // sluice throughput ×2.5 while fueled
    fuelTank: number          // fuel supply (0–FUEL_TANK_CAP); filled by trader fuel runs
    traderFuelTripTicks: number // 0 = idle; >0 = trader is on a fuel run

    // Changelog tracking (persisted)
    lastSeenChangelogVersion: string  // last changelog version player acknowledged

    // Lifetime stats (persisted, never reset)
    totalGoldExtracted: number  // cumulative gold panned across all runs

    // Settings (persisted)
    timePlayed: number // total ticks played
    darkMode: boolean

    // Toasts (transient, not persisted)
    toasts: Toast[]

    // Floating number animations (transient, not persisted)
    floatingNumbers: FloatingNumber[]

    // Dev tools (transient, not persisted)
    devMode: boolean
    devLogs: string[]

    // Internal Helpers
    _accumulator: number // leftover fractional time from RAF

    // Actions - Core
    pause: () => void
    resume: () => void
    togglePause: () => void
    setTimeScale: (s: number) => void
    reset: () => void // soft reset of run values
    hardResetSave: () => void // wipe LocalStorage + state
    exportSave: () => string // JSON string for backup/share
    importSave: (json: string) => void // load JSON (with migration)
    stepSimulation: (dtMs: number) => void // variable dt from raf -> converts into fixed step
    _fixedTick: () => void

    // Actions - Game
    scoopDirt: () => void // manual action - fills bucket
    emptyBucket: () => void // empties bucket into pan (no sluice) or adds to sluice box if bucket fits in remaining space
    cleanMoss: () => void // transfers miner's moss paydirt into the pan (capped at pan capacity)
    detectPatch: () => void // manual action - advances detection progress toward a high-yield patch
    sluiceDirt: () => void // manual action (costs dirt, produces paydirt) - DEPRECATED, use emptyBucket
    panForGold: () => void // manual action (costs paydirt)
    travelTo: (location: 'mine' | 'town') => void // instant location change (internal/dev use)
    startTravel: (destination: 'mine' | 'town') => void // begins timed travel
    cancelTravel: () => void // aborts travel, player stays at current location
    buyVehicle: (tier: number) => boolean
    buyCargoUpgrade: () => boolean
    loadFurnace: () => void  // transfer gold flakes → furnaceFilled (up to FURNACE_CAPACITY)
    toggleFurnace: () => void // toggle furnaceRunning switch
    collectBars: () => void  // move furnaceBars → goldBarsAtMine
    certifyBars: () => boolean  // pay CERT_FEE in gold, move goldBarsAtMine → goldBarsCertified (collect at 1.2×)
    sellBars: () => void  // convert goldBars (at town) → gold wallet
    buyUpgrade: (upgrade: string) => boolean // returns success

    // Hiring Hall actions (#113, #114)
    hireEmployee: (employeeId: string) => boolean
    dismissEmployee: (employeeId: string) => void
    refreshDraftPool: () => boolean
    assignEmployee: (employeeId: string, role: Role) => boolean
    unassignEmployee: (employeeId: string) => void
    buyRoleSlot: (role: Role) => boolean // stub — pricing in later issues
    mergeEmployees: (ids: [string, string, string]) => boolean
    postedJobs: Partial<Record<Role, boolean>>
    postJob: (role: Role) => boolean

    // Heavy equipment (v1.31, purchased from Blacksmith)
    buyHeavyEquipment: (item: 'excavator' | 'washplant') => boolean
    // Trader fuel runs (v1.31)
    sendTraderForFuel: () => boolean

    // Toasts
    addToast: (message: string, type?: ToastType) => void
    dismissToast: (id: number) => void

    // Floating numbers
    addFloatingNumber: (resource: 'gold', amount: number) => void

    // Settings
    setDarkMode: (dark: boolean) => void
    setLastSeenChangelogVersion: (version: string) => void

    // Dev tools
    toggleDevMode: () => void

    // Commission system (replaces prestige)
    selectCommission: (npcId: NPCId | null) => boolean
}

// Upgrade costs and definitions
export const UPGRADES = {
    shovel: { baseCost: 10, multiplier: 1.15, dirtPerSec: 3 },
    pan: { baseCost: 25, multiplier: 1.15, goldPerSec: 1.5 },
    cart: { baseCost: 100, multiplier: 1.2 },
    betterShovel: { baseCost: 50, multiplier: 1.3 }, // increases manual scoop
    betterPan: { baseCost: 100, multiplier: 1.3 }, // increases manual pan
    betterSluice: { baseCost: 75, multiplier: 1.4 }, // increases sluice worker bonus
    betterFurnace: { baseCost: 300, multiplier: 1.4 }, // increases smelt rate
    haulerWorker: { baseCost: 35, multiplier: 1.2 }, // auto-empties bucket into sluice/pan when full
    sluiceWorker: { baseCost: 75, multiplier: 1.2, extractionBonus: 0.1 }, // +10% extraction per worker
    furnaceWorker: { baseCost: 150, multiplier: 1.25 }, // auto-loads, smelts, and collects gold bars
    detectorWorker: { baseCost: 100, multiplier: 1.2, spotsPerSec: 0.5 },
};

// Equipment costs (one-time purchases - unlock workers)
export const EQUIPMENT = {
    sluiceBox: { cost: 200 }, // Unlocks sluice workers
    furnace: { cost: 1500 }, // Unlocks furnace workers + removes fee
    metalDetector: { cost: 350 }, // Unlocks detect action + detector workers
    motherlode: { cost: 500 }, // 20% chance of 3× spots per detect
};

// Cost to post the job opening after buying the equipment (resets each season)
export const JOB_POSTING_COSTS: Partial<Record<Role, number>> = {
    sluiceOperator:   300,
    driver:           300,
    furnaceOperator:  2500,
    detectorOperator: 600,
    teamster:         500,
};

// Vehicle tiers for travel mechanic
export const VEHICLE_TIERS = [
    { name: 'On Foot',     travelSecs: 15,  cost: 0 },
    { name: 'Mule Cart',   travelSecs: 8,   cost: 150 },
    { name: 'Steam Wagon', travelSecs: 4,   cost: 750 },
    { name: 'Motor Truck', travelSecs: 2,   cost: 3000 },
] as const;

export function getTravelDurationTicks(vehicleTier: number): number {
    return (VEHICLE_TIERS[vehicleTier as 0|1|2|3]?.travelSecs ?? 60) * 60;
}

// Carry capacity: oz of gold one trip can haul, by vehicle tier, raised by cargo upgrades.
// The driver uses the same vehicle, so he is held to the same limit.
export const VEHICLE_CARRY_CAPACITY = [100, 250, 750, 2000] as const;
export const CARGO_MULTIPLIERS = [1, 1.5, 2, 3] as const;
export const CARGO_UPGRADE_COSTS = [100, 400, 1500] as const;
export { MAX_CARGO_UPGRADES };

export function getCarryCapacity(vehicleTier: number, cargoUpgrades: number): number {
    const base = VEHICLE_CARRY_CAPACITY[vehicleTier as 0|1|2|3] ?? VEHICLE_CARRY_CAPACITY[0];
    return base * (CARGO_MULTIPLIERS[cargoUpgrades as 0|1|2|3] ?? 1);
}

/** What goes on one trip: certified bars first (worth most), then bars, then flakes. The rest stays at the mine. */
export function loadCargo(capacity: number, certified: number, bars: number, flakes: number) {
    let room = Math.max(0, capacity);
    const take = (available: number) => {
        const amount = Math.min(Math.max(0, available), room);
        room -= amount;
        return amount;
    };
    return { certified: take(certified), bars: take(bars), flakes: take(flakes) };
}

/** What the driver hauls per trip: as much as his skill allows, up to what the vehicle holds. */
export function getDriverCapacity(driverPower: number, vehicleTier: number, cargoUpgrades: number): number {
    return Math.min(DRIVER_BASE_CAPACITY + driverPower * DRIVER_CAP_RATE, getCarryCapacity(vehicleTier, cargoUpgrades));
}

// Constants
export const GOLD_BAR_CERTIFIED_BONUS = 1.2; // certified bars yield 20% more gold oz when collected
export const CERT_FEE = 25;                   // gold oz to certify all bars in hand
export const FURNACE_CAPACITY = 10;           // oz of gold flakes the furnace holds
export const SMELT_RATE_BASE = 1.0;        // oz flakes → bars per second (× furnaceGear)
export const BASE_EXTRACTION = 0.2; // 20% base gold extraction rate
export const FLAKES_HAUL_FEE = 0.15; // 15% lost when driver delivers raw flakes — smelt into bars to avoid

// Engine-powered machinery (v1.29) + trader fuel runs (v1.31)
export const FUEL_TANK_CAP = 50;
export const EXCAVATOR_FUEL_RATE = 0.4;  // fuel/sec while excavator is running
export const WASHPLANT_FUEL_RATE = 0.3;  // fuel/sec while washplant is running
export const EXCAVATOR_MINE_MULT = 3.0;  // dirt rate multiplier when fueled
export const WASHPLANT_SLUICE_MULT = 2.5;// sluice drain rate multiplier when fueled
export const EXCAVATOR_COST_BARS = 25;
export const WASHPLANT_COST_BARS = 30;
export const TRADER_FUEL_COST = 75;      // gold oz per trader fuel run
export const TRADER_FUEL_AMOUNT = FUEL_TANK_CAP; // fuel delivered per run (fills tank)

// Trader head-start: oz of gold granted at the start of each new season (indexed by trader level)
export const TRADER_HEAD_START = [0, 0, 25, 75, 200] as const;
export function getTraderHeadStart(traderLevel: number): number {
    return TRADER_HEAD_START[Math.min(traderLevel, TRADER_HEAD_START.length - 1)] ?? 0;
}

// Driver carrier constants
export const DRIVER_BASE_CAPACITY = 10;  // oz per trip at power 0
export const DRIVER_CAP_RATE = 8;        // oz per power unit

// Tool upgrade tiers (5 tiers, fixed costs) — defined in data/tools.ts
export { MAX_TOOL_TIER, TOOL_TIERS } from "../data/tools";
import { MAX_TOOL_TIER } from "../data/tools";
export const SHOVEL_TIER_COSTS = [10, 50, 200, 800, 3000] as const;
export const PAN_TIER_COSTS = [10, 50, 200, 800, 3000] as const;

// Wage system - base wages per second

export function getUpgradeCost(baseUpgrade: string, owned: number): number {
    const upgrade = UPGRADES[baseUpgrade as keyof typeof UPGRADES];
    if (!upgrade) return Infinity;
    return Math.floor(upgrade.baseCost * Math.pow(upgrade.multiplier, owned));
}

// Stat-to-output rates (calibrated so a Common employee at level 0 matches the old per-worker rate).
// Common L0: brawn=1, hustle=1 → power = 1*0.5 + 1*0.25 = 0.75. Rates scaled ×4 vs original.
export const MINER_DIRT_RATE = 3.2;            // dirt/sec per power unit
export const PROSPECTOR_PAN_RATE = 1.6;        // pan/sec per power unit
export const SLUICE_DRAIN_BOOST_RATE = 8 / 15; // drain multiplier per power unit
export const SLUICE_EXTRACTION_RATE = 4 / 37.5;// extraction bonus per power unit
export const DETECTOR_PROGRESS_RATE = 8 / 15;  // spots/sec per power unit

// Per-role skill system — power comes directly from role-specific XP level
export const SKILL_BASE: Record<Rarity, number> = {
    common: 1.0, uncommon: 1.5, rare: 2.0, epic: 2.5, legendary: 3.0,
};
export const SKILL_PER_LEVEL = 0.3; // power added per level-up in a role

export const MAX_EXTRACTION_RATE = 0.8; // sluice ops cannot push extraction above this

/** Power for a role = rarity base + role level × 0.3 */
export function getEmployeeRolePower(e: Employee, role: Role): number {
    const level = getEmployeeLevel(e.xpByRole[role] ?? 0, e.rarity);
    return SKILL_BASE[e.rarity] + level * SKILL_PER_LEVEL;
}

export const EMPLOYEE_LEVEL_CAPS: Record<Rarity, number> = {
    common: 10, uncommon: 15, rare: 20, epic: 25, legendary: 30,
};

export const EMPLOYEE_XP_RATE = 1 / 300; // 1 XP per 5 seconds of active work

export function getEmployeeLevel(xp: number, rarity: Rarity): number {
    return Math.min(Math.floor(Math.sqrt(xp / 10)), EMPLOYEE_LEVEL_CAPS[rarity]);
}

/** Sum of stat-driven power for all employees assigned to a role */
export function getAssignedPower(employees: Employee[], role: Role): number {
    return employees
        .filter(e => e.assignedRole === role)
        .reduce((sum, e) => sum + getEmployeeRolePower(e, role), 0);
}

/** Count of employees assigned to a role */
export function countAssigned(employees: Employee[], role: Role): number {
    return employees.filter(e => e.assignedRole === role).length;
}

// ─── Employee generation (Hiring Hall, #113) ─────────────────────────────────

export const HIRE_COSTS: Record<Rarity, number> = {
    common: 25,
    uncommon: 75,
    rare: 200,
    epic: 500,
    legendary: 1500,
};

export function getHireCost(e: Employee): number {
    return HIRE_COSTS[e.rarity];
}

// Assayer certification (#116)
// CERT_FEE is defined above (line ~293). UNCERTIFIED_BAR_PENALTY removed (no penalty in gold-as-currency model).

// Role slot upgrades (#117) — all roles start at 1 slot; extras are purchased
export const DEFAULT_ROLE_SLOTS: RoleSlots = { miner: 1, hauler: 1, prospector: 1, sluiceOperator: 1, driver: 1, furnaceOperator: 1, detectorOperator: 1, certifier: 1, teamster: 1 };
export const ROLE_SLOT_COSTS: Record<Role, number[]> = {
    miner:            [100, 250, 500, 900, 1400],   // max 6
    hauler:           [150, 400, 800],               // max 4
    prospector:       [150, 350, 650, 1100],         // max 5
    sluiceOperator:   [300, 650, 1200],              // max 4
    driver:           [600, 1200],                   // max 3
    furnaceOperator:  [450, 900],                    // max 3
    detectorOperator: [400, 800],                    // max 3
    certifier:        [1000],                        // max 2
    teamster:         [800],                         // max 2
};

const _EMP_FIRST_NAMES = ['Jake', 'Clara', 'Hank', 'Mae', 'Buck', 'Ruth', 'Clem', 'Ida', 'Silas', 'Nell', 'Amos', 'Vera', 'Ezra', 'Pearl', 'Jeb', 'Flora', 'Gus', 'Ada', 'Doc', 'Lily'];
const _EMP_LAST_NAMES = ['Copper', 'Nugget', 'Vane', 'Frost', 'Crane', 'Hollow', 'Pike', 'Stone', 'Wells', 'Ash', 'Colt', 'Ridge', 'Marsh', 'Fox', 'Briggs', 'Slater', 'Quinn', 'Morrow', 'Drake', 'Finch'];

const _RARITY_WEIGHTS: [Rarity, number][] = [
    ['common', 60], ['uncommon', 25], ['rare', 10], ['epic', 4], ['legendary', 1],
];

let _empGenSeq = 0;

export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const _RARITY_ORDER = RARITY_ORDER;

// Cost to forge 3 crew of rarity N into 1 of rarity N+1
export const MERGE_COSTS: Record<Rarity, number> = {
    common:    0,    // unused — can't merge into common
    uncommon:  50,
    rare:      150,
    epic:      400,
    legendary: 1000,
};

function _rollRarity(maxRarity: Rarity = 'legendary'): Rarity {
    const maxIdx = _RARITY_ORDER.indexOf(maxRarity);
    const allowed = _RARITY_WEIGHTS.filter(([r]) => _RARITY_ORDER.indexOf(r) <= maxIdx);
    const total = allowed.reduce((s, [, w]) => s + w, 0);
    let roll = Math.random() * total;
    for (const [r, w] of allowed) { roll -= w; if (roll <= 0) return r; }
    return 'common';
}


export function generateEmployee(maxRarity: Rarity = 'legendary'): Employee {
    const rarity = _rollRarity(maxRarity);
    const first = _EMP_FIRST_NAMES[Math.floor(Math.random() * _EMP_FIRST_NAMES.length)];
    const last = _EMP_LAST_NAMES[Math.floor(Math.random() * _EMP_LAST_NAMES.length)];
    return {
        id: `emp-${Date.now()}-${++_empGenSeq}`,
        name: `${first} ${last}`,
        rarity,
        xpByRole: {},
        assignedRole: null,
    };
}

function _generateDraftPool(maxRarity: Rarity = 'legendary', poolSize = 4): Employee[] {
    return Array.from({ length: poolSize }, () => generateEmployee(maxRarity));
}

// ─────────────────────────────────────────────────────────────────────────────

export const gameStore = createStore<GameState>()(
    persist(
        devtools((set, get) => ({
            isPaused: false,
            toasts: [],
            floatingNumbers: [],
            tickCount: 0,
            timeScale: 1,
            location: 'mine',

            // Manual action state
            bucketFilled: 0,
            panFilled: 0,
            sluiceBoxFilled: 0,
            minersMossFilled: 0,
            mossLockedForFill: false,

            // Resources
            dirt: 0,
            paydirt: 0,
            gold: 0,
            goldAtMine: 0,

            // Employees (v29)
            employees: [],
            roleSlots: { ...DEFAULT_ROLE_SLOTS },
            postedJobs: {},
            storyNPCs: { traderArrived: false, tavernBuilt: false, assayerArrived: false, blacksmithArrived: false },
            seasonNumber: 1,
            npcsRetained: 0,
            draftPool: [],
            draftPoolRefreshCost: 10,

            // Cart count
            carts: 0,

            // Equipment
            hasSluiceBox: false,
            hasFurnace: false,

            // Manual powers
            scoopPower: 1,
            sluicePower: 1,
            panPower: 1,

            // Equipment gear levels
            sluiceGear: 1,
            furnaceGear: 1,

            // Unlocks
            unlockedPanning: false,
            unlockedTown: false,

            // Season / commission system
            runGoldMined: 0,
            npcLevels: { trader: 0, tavernKeeper: 0, assayer: 0, blacksmith: 0 },
            pendingCommission: null,

            // Money gear upgrades
            bucketUpgrades: 0,
            panCapUpgrades: 0,
            panSpeedUpgrades: 0,

            // Travel mechanic
            vehicleTier: 0,
            cargoUpgrades: 0,
            isTraveling: false,
            travelProgress: 0,
            travelDestination: 'mine' as const,
            driverTripTicks: 0,

            // Metal detector
            richDirtInBucket: 0,
            richDirtInSluice: 0,
            hasMetalDetector: false,
            hasMotherlode: false,
            detectProgress: 0,
            detectTarget: 0,
            patchActive: false,
            patchRemaining: 0,
            patchCapacity: 0,

            // Furnace active smelting
            furnaceFilled: 0,
            furnaceRunning: false,
            furnaceBars: 0,
            goldBarsAtMine: 0,
            goldBars: 0,

            // Driver carrier
            driverCarryingFlakes: 0,
            driverCarryingBars: 0,
            goldBarsCertified: 0,

            // Engine-powered machinery
            hasExcavator: false,
            hasWashplant: false,
            fuelTank: 0,
            traderFuelTripTicks: 0,

            // Changelog tracking
            lastSeenChangelogVersion: defaultSaveV43().lastSeenChangelogVersion,

            // Lifetime stats
            totalGoldExtracted: 0,

            // Settings
            timePlayed: 0,
            darkMode: false,

            _accumulator: 0,
            // Dev tools
            devMode: false,
            devLogs: [],

            pause: () => set({ isPaused: true}),
            resume: () => set({ isPaused: false}),
            togglePause: () => set((s) => ({ isPaused: !s.isPaused})),
            setTimeScale: (s: number) => set({ timeScale: Math.max(0, s) }),

            // Soft reset: clears run values, keeps meta like timeScale (and doesn't wipe storage schema/version)
            reset: () => {
                set((s) => ({
                    ...s,
                    isPaused: false,
                    toasts: [],
                    floatingNumbers: [],
                    tickCount: 0,
                    location: 'mine',
                    bucketFilled: 0,
                    panFilled: 0,
                    sluiceBoxFilled: 0,
                    minersMossFilled: 0,
                    mossLockedForFill: false,
                    dirt: 0,
                    paydirt: 0,
                    gold: 0,
                    goldAtMine: 0,
                    employees: [],
                    carts: 0,
                    hasSluiceBox: false,
                    hasFurnace: false,
                    scoopPower: 1,
                    sluicePower: 1,
                    panPower: 1,
                    sluiceGear: 1,
                    furnaceGear: 1,
                    unlockedPanning: false,
                    unlockedTown: false,
                    runGoldMined: 0,
                    vehicleTier: 0,
                    cargoUpgrades: 0,
                    isTraveling: false,
                    travelProgress: 0,
                    travelDestination: 'mine' as const,
                    driverTripTicks: 0,
                    richDirtInBucket: 0,
                    richDirtInSluice: 0,
                    hasMetalDetector: false,
                    hasMotherlode: false,
                    detectProgress: 0,
                    detectTarget: 0,
                    patchActive: false,
                    patchRemaining: 0,
                    patchCapacity: 0,
                    furnaceFilled: 0,
                    furnaceRunning: false,
                    furnaceBars: 0,
                    goldBarsAtMine: 0,
                    goldBars: 0,
                    driverCarryingFlakes: 0,
                    driverCarryingBars: 0,
                    goldBarsCertified: 0,
                    _accumulator: 0,
                    devMode: false,
                    devLogs: [],
                    // npcLevels, roleSlots, storyNPCs, seasonNumber preserved (permanent)
                    // lastSeenChangelogVersion preserved (not run-specific)
                }))
            },
            // Hard reset: wipe LocalStorage + restore defaults
            hardResetSave: () => {
                get().pause();
                window.localStorage.removeItem(STORAGE_KEY);
                set({
                    isPaused: false,
                    floatingNumbers: [],
                    tickCount: 0,
                    timeScale: 1,
                    location: 'mine',
                    bucketFilled: 0,
                    panFilled: 0,
                    sluiceBoxFilled: 0,
                    minersMossFilled: 0,
                    mossLockedForFill: false,
                    dirt: 0,
                    paydirt: 0,
                    gold: 0,
                    goldAtMine: 0,
                    employees: [],
                    roleSlots: { ...DEFAULT_ROLE_SLOTS },
                    postedJobs: {},
                    storyNPCs: { traderArrived: false, tavernBuilt: false, assayerArrived: false, blacksmithArrived: false },
                    seasonNumber: 1,
                    npcsRetained: 0,
                    draftPool: [],
                    draftPoolRefreshCost: 10,
                    carts: 0,
                    hasSluiceBox: false,
                    hasFurnace: false,
                    scoopPower: 1,
                    sluicePower: 1,
                    panPower: 1,
                    sluiceGear: 1,
                    furnaceGear: 1,
                    unlockedPanning: false,
                    unlockedTown: false,
                    runGoldMined: 0,
                    npcLevels: { trader: 0, tavernKeeper: 0, assayer: 0, blacksmith: 0 },
                    pendingCommission: null,
                    bucketUpgrades: 0,
                    panCapUpgrades: 0,
                    panSpeedUpgrades: 0,
                    vehicleTier: 0,
                    cargoUpgrades: 0,
                    isTraveling: false,
                    travelProgress: 0,
                    travelDestination: 'mine' as const,
                    driverTripTicks: 0,
                    timePlayed: 0,
                    darkMode: false,
                    hasExcavator: false,
                    hasWashplant: false,
                    fuelTank: 0,
                    traderFuelTripTicks: 0,
                    richDirtInBucket: 0,
                    richDirtInSluice: 0,
                    hasMetalDetector: false,
                    hasMotherlode: false,
                    detectProgress: 0,
                    detectTarget: 0,
                    patchActive: false,
                    patchRemaining: 0,
                    patchCapacity: 0,
                    furnaceFilled: 0,
                    furnaceRunning: false,
                    furnaceBars: 0,
                    goldBarsAtMine: 0,
                    goldBars: 0,
                    driverCarryingFlakes: 0,
                    driverCarryingBars: 0,
                    goldBarsCertified: 0,
                    lastSeenChangelogVersion: defaultSaveV43().lastSeenChangelogVersion,
                    totalGoldExtracted: 0,
                    _accumulator: 0,
                    devMode: false,
                    devLogs: [],
                });
                document.documentElement.classList.remove('dark');
            },

            exportSave: () => {
                const s = get();

                const save: LatestSave = {
                    version: SCHEMA_VERSION,
                    tickCount: s.tickCount,
                    timeScale: s.timeScale,
                    location: s.location,
                    travelDestination: s.travelDestination,
                    bucketFilled: s.bucketFilled,
                    panFilled: s.panFilled,
                    sluiceBoxFilled: s.sluiceBoxFilled,
                    minersMossFilled: s.minersMossFilled,
                    dirt: s.dirt,
                    paydirt: s.paydirt,
                    gold: s.gold,
                    goldAtMine: s.goldAtMine,
                    employees: s.employees,
                    roleSlots: s.roleSlots,
                    storyNPCs: s.storyNPCs,
                    seasonNumber: s.seasonNumber,
                    npcsRetained: s.npcsRetained,
                    draftPool: s.draftPool,
                    draftPoolRefreshCost: s.draftPoolRefreshCost,
                    carts: s.carts,
                    hasSluiceBox: s.hasSluiceBox,
                    hasFurnace: s.hasFurnace,
                    scoopPower: s.scoopPower,
                    sluicePower: s.sluicePower,
                    panPower: s.panPower,
                    sluiceGear: s.sluiceGear,
                    furnaceGear: s.furnaceGear,
                    unlockedPanning: s.unlockedPanning,
                    unlockedTown: s.unlockedTown,
                    runGoldMined: s.runGoldMined,
                    npcLevels: s.npcLevels,
                    pendingCommission: s.pendingCommission,
                    bucketUpgrades: s.bucketUpgrades,
                    panCapUpgrades: s.panCapUpgrades,
                    panSpeedUpgrades: s.panSpeedUpgrades,
                    vehicleTier: s.vehicleTier,
                    cargoUpgrades: s.cargoUpgrades,
                    timePlayed: s.timePlayed,
                    darkMode: s.darkMode,
                    lastSeenChangelogVersion: s.lastSeenChangelogVersion,
                    totalGoldExtracted: s.totalGoldExtracted,
                    richDirtInBucket: s.richDirtInBucket,
                    richDirtInSluice: s.richDirtInSluice,
                    hasMetalDetector: s.hasMetalDetector,
                    hasMotherlode: s.hasMotherlode,
                    detectProgress: s.detectProgress,
                    detectTarget: s.detectTarget,
                    patchActive: s.patchActive,
                    patchRemaining: s.patchRemaining,
                    patchCapacity: s.patchCapacity,
                    furnaceFilled: s.furnaceFilled,
                    furnaceRunning: s.furnaceRunning,
                    furnaceBars: s.furnaceBars,
                    goldBarsAtMine: s.goldBarsAtMine,
                    goldBars: s.goldBars,
                    driverCarryingFlakes: s.driverCarryingFlakes,
                    driverCarryingBars: s.driverCarryingBars,
                    goldBarsCertified: s.goldBarsCertified,
                    postedJobs: s.postedJobs,
                    hasExcavator: s.hasExcavator,
                    hasWashplant: s.hasWashplant,
                    fuelTank: s.fuelTank,
                    traderFuelTripTicks: s.traderFuelTripTicks,
                };
                return JSON.stringify(save, null, 2);
            },

            importSave: (json: string) => {
                let raw: unknown;

                try {
                    raw = JSON.parse(json);
                } catch (e) {
                    console.error("Invalid JSON provided to importSave", e);
                    return;
                }
                const maybeObj = raw as { version?: unknown };
                const fromVersion =
                    typeof maybeObj.version === "number" ? maybeObj.version : undefined;
                const migrated = migrateToLatest(raw, fromVersion);
                set((s) => ({
                    ...s,
                    tickCount: migrated.tickCount,
                    timeScale: migrated.timeScale,
                    location: migrated.location,
                    bucketFilled: migrated.bucketFilled,
                    panFilled: migrated.panFilled,
                    sluiceBoxFilled: migrated.sluiceBoxFilled,
                    minersMossFilled: migrated.minersMossFilled,
                    dirt: migrated.dirt,
                    paydirt: migrated.paydirt,
                    gold: migrated.gold,
                    // Cargo on the road goes back to mine stock, as it does on reload: the trip isn't saved
                    goldAtMine: migrated.goldAtMine + migrated.driverCarryingFlakes,
                    employees: migrated.employees,
                    roleSlots: migrated.roleSlots,
                    storyNPCs: migrated.storyNPCs,
                    seasonNumber: migrated.seasonNumber,
                    npcsRetained: migrated.npcsRetained,
                    draftPool: migrated.draftPool,
                    draftPoolRefreshCost: migrated.draftPoolRefreshCost,
                    carts: migrated.carts,
                    hasSluiceBox: migrated.hasSluiceBox,
                    hasFurnace: migrated.hasFurnace,
                    scoopPower: migrated.scoopPower,
                    sluicePower: migrated.sluicePower,
                    panPower: migrated.panPower,
                    sluiceGear: migrated.sluiceGear,
                    furnaceGear: migrated.furnaceGear,
                    unlockedPanning: migrated.unlockedPanning,
                    unlockedTown: migrated.unlockedTown,
                    runGoldMined: migrated.runGoldMined,
                    npcLevels: migrated.npcLevels,
                    pendingCommission: migrated.pendingCommission,
                    bucketUpgrades: migrated.bucketUpgrades,
                    panCapUpgrades: migrated.panCapUpgrades,
                    panSpeedUpgrades: migrated.panSpeedUpgrades,
                    vehicleTier: migrated.vehicleTier,
                    cargoUpgrades: migrated.cargoUpgrades,
                    // A trip under way belongs to the old game
                    isTraveling: false,
                    travelProgress: 0,
                    timePlayed: migrated.timePlayed,
                    darkMode: migrated.darkMode,
                    lastSeenChangelogVersion: migrated.lastSeenChangelogVersion,
                    totalGoldExtracted: migrated.totalGoldExtracted,
                    richDirtInBucket: migrated.richDirtInBucket,
                    richDirtInSluice: migrated.richDirtInSluice,
                    hasMetalDetector: migrated.hasMetalDetector,
                    hasMotherlode: migrated.hasMotherlode,
                    detectProgress: migrated.detectProgress,
                    detectTarget: migrated.detectTarget,
                    patchActive: migrated.patchActive,
                    patchRemaining: migrated.patchRemaining,
                    patchCapacity: migrated.patchCapacity,
                    furnaceFilled: migrated.furnaceFilled,
                    furnaceRunning: migrated.furnaceRunning,
                    furnaceBars: migrated.furnaceBars,
                    goldBarsAtMine: migrated.goldBarsAtMine + migrated.driverCarryingBars,
                    goldBars: migrated.goldBars,
                    driverCarryingFlakes: 0,
                    driverCarryingBars: 0,
                    driverTripTicks: 0,
                    goldBarsCertified: migrated.goldBarsCertified,
                    postedJobs: migrated.postedJobs,
                    hasExcavator: migrated.hasExcavator,
                    hasWashplant: migrated.hasWashplant,
                    fuelTank: migrated.fuelTank,
                    traderFuelTripTicks: migrated.traderFuelTripTicks,
                }));
                // Apply darkMode immediately
                if (migrated.darkMode) {
                    document.documentElement.classList.add('dark');
                } else {
                    document.documentElement.classList.remove('dark');
                }
            },

            stepSimulation: (dtMs: number) => {
                const { isPaused, timeScale } = get();
                if ( isPaused || timeScale <= 0) return;

                const scaled = dtMs * timeScale
                let acc = get()._accumulator + scaled;

                while (acc >= FIXED_DT_MS) {
                    get()._fixedTick();
                    acc -= FIXED_DT_MS;
                }

                set({ _accumulator: acc });
        },

            // Game Actions
            scoopDirt: () => {
                set((s) => {
                    const bucketCap = getEffectiveBucketCapacity(s.bucketUpgrades);
                    // Can't scoop if bucket is full
                    if (s.bucketFilled >= bucketCap) return s;

                    const gained = s.scoopPower;
                    const newFilled = Math.min(s.bucketFilled + gained, bucketCap);

                    // Unlock panning once the bucket is full for the first time
                    const newUnlocks = newFilled >= bucketCap && !s.unlockedPanning;

                    if (s.patchActive && s.patchRemaining > 0) {
                        // Scoop rich dirt from the active patch first
                        const richGained = Math.min(gained, s.patchRemaining);
                        const newPatchRemaining = s.patchRemaining - richGained;
                        const newRichDirtInBucket = Math.min(newFilled, s.richDirtInBucket + richGained);
                        return {
                            bucketFilled: newFilled,
                            richDirtInBucket: newRichDirtInBucket,
                            patchRemaining: newPatchRemaining,
                            patchActive: newPatchRemaining > 0,
                            unlockedPanning: s.unlockedPanning || newUnlocks,
                        };
                    }

                    return {
                        bucketFilled: newFilled,
                        unlockedPanning: s.unlockedPanning || newUnlocks,
                    };
                });
            },

            emptyBucket: () => {
                set((s) => {
                    if (s.bucketFilled === 0) return s;

                    if (s.hasSluiceBox) {
                        // Sluice path: bucket adds to sluice as long as it fits
                        const sluiceCap = getEffectivePanCapacity(s.panCapUpgrades);
                        if (s.sluiceBoxFilled + s.bucketFilled > sluiceCap) return s;
                        return { sluiceBoxFilled: s.sluiceBoxFilled + s.bucketFilled, bucketFilled: 0, richDirtInSluice: s.richDirtInSluice + s.richDirtInBucket, richDirtInBucket: 0 };
                    }

                    // Direct pan path (no sluice box): entire bucket must fit
                    const panCap = getEffectivePanCapacity(s.panCapUpgrades);
                    if (s.panFilled + s.bucketFilled > panCap) return s;
                    return {
                        panFilled: s.panFilled + s.bucketFilled,
                        bucketFilled: 0,
                        richDirtInBucket: 0,
                    };
                });
            },

            cleanMoss: () => {
                set((s) => {
                    if (s.minersMossFilled <= 0) return s;
                    const panCap = getEffectivePanCapacity(s.panCapUpgrades);
                    const spaceInPan = panCap - s.panFilled;
                    const consumed = Math.min(1, s.minersMossFilled);
                    const produced = Math.min(consumed * 3, spaceInPan);
                    if (consumed <= 0 || produced <= 0) return s;
                    return {
                        minersMossFilled: s.minersMossFilled - consumed,
                        panFilled: s.panFilled + produced,
                    };
                });
            },

            detectPatch: () => {
                set((s) => {
                    if (!s.hasMetalDetector) return s;
                    if (s.patchActive) return s; // already have an active patch

                    // Roll a random target on the first click of a new search
                    const target = s.detectTarget === 0
                        ? Math.floor(Math.random() * (DETECT_TARGET_MAX - DETECT_TARGET_MIN + 1)) + DETECT_TARGET_MIN
                        : s.detectTarget;

                    const progress = s.detectProgress + DETECT_PROGRESS_PER_CLICK;

                    if (progress >= target) {
                        // Patch discovered!
                        const baseCapacity = Math.floor(Math.random() * (PATCH_CAPACITY_MAX - PATCH_CAPACITY_MIN + 1)) + PATCH_CAPACITY_MIN;
                        const isMotherlode = s.hasMotherlode && Math.random() < MOTHERLODE_CHANCE;
                        const capacity = isMotherlode ? baseCapacity * 3 : baseCapacity;
                        return { detectProgress: 0, detectTarget: 0, patchActive: true, patchRemaining: capacity, patchCapacity: capacity };
                    }

                    return { detectProgress: progress, detectTarget: target };
                });
            },

            sluiceDirt: () => {
                set((s) => {
                    if (!s.hasSluiceBox) return s; // Need sluice box to sluice
                    if (s.dirt < 1) return s; // Need dirt to sluice

                    const dirtUsed = Math.min(s.dirt, 1);
                    const paydirtGained = dirtUsed * s.sluicePower;

                    return {
                        dirt: s.dirt - dirtUsed,
                        paydirt: s.paydirt + paydirtGained,
                    };
                });
            },

            panForGold: () => {
                const s = get();
                if (s.panFilled <= 0) return;
                const materialUsed = Math.min(s.panFilled, getEffectivePanClickAmount(s.panSpeedUpgrades));
                let extractionRate = BASE_EXTRACTION;
                extractionRate += getAssignedPower(s.employees, 'sluiceOperator') * SLUICE_EXTRACTION_RATE * s.sluiceGear;
                extractionRate = Math.min(extractionRate, MAX_EXTRACTION_RATE);
                // Paydirt from sluice box yields significantly more gold per unit
                const paydirtMultiplier = s.hasSluiceBox ? PAYDIRT_YIELD_MULTIPLIER : 1;
                const baseGold = materialUsed * s.panPower * extractionRate * paydirtMultiplier;
                set({ panFilled: s.panFilled - materialUsed, goldAtMine: s.goldAtMine + baseGold, totalGoldExtracted: s.totalGoldExtracted + baseGold });
                get().addFloatingNumber('gold', baseGold);
            },

            travelTo: (location: 'mine' | 'town') => {
                set({ location });
            },

            startTravel: (destination: 'mine' | 'town') => {
                const s = get();
                if (s.isTraveling || s.location === destination) return;
                set({
                    isTraveling: true,
                    travelDestination: destination,
                    travelProgress: 0,
                });
            },

            cancelTravel: () => {
                set({ isTraveling: false, travelProgress: 0 });
            },

            buyVehicle: (tier: number) => {
                const s = get();
                if (tier < 1 || tier > 3) return false;
                if (tier <= s.vehicleTier) return false;
                if (tier !== s.vehicleTier + 1) return false; // must buy in order
                const tierData = VEHICLE_TIERS[tier as 1|2|3];
                if (s.gold < tierData.cost) return false;
                set({ gold: s.gold - tierData.cost, vehicleTier: tier });
                get().addToast(`🚗 ${tierData.name} purchased! Travel: ${tierData.travelSecs}s`, 'success');
                return true;
            },

            buyCargoUpgrade: () => {
                const s = get();
                if (s.cargoUpgrades >= MAX_CARGO_UPGRADES) return false;
                const cost = CARGO_UPGRADE_COSTS[s.cargoUpgrades as 0|1|2];
                if (s.gold < cost) return false;
                const cargoUpgrades = s.cargoUpgrades + 1;
                set({ gold: s.gold - cost, cargoUpgrades });
                get().addToast(`🎒 Cargo space upgraded! Each trip carries ${getCarryCapacity(s.vehicleTier, cargoUpgrades)} oz`, 'success');
                return true;
            },

            // ─── Hiring Hall actions (#113, #114) ────────────────────────────

            hireEmployee: (employeeId: string) => {
                const s = get();
                const emp = s.draftPool.find(e => e.id === employeeId);
                if (!emp) return false;
                const cost = HIRE_COSTS[emp.rarity];
                if (s.gold < cost) return false;
                set({
                    gold: s.gold - cost,
                    draftPool: s.draftPool.filter(e => e.id !== employeeId),
                    employees: [...s.employees, emp],
                });
                return true;
            },

            dismissEmployee: (employeeId: string) => {
                set(s => ({ employees: s.employees.filter(e => e.id !== employeeId) }));
            },

            mergeEmployees: ([id1, id2, id3]: [string, string, string]) => {
                const s = get();
                const inputs = [id1, id2, id3].map(id => s.employees.find(e => e.id === id));
                if (inputs.some(e => !e)) return false;
                const [a, b, c] = inputs as Employee[];
                // All must be same rarity and unassigned
                if (a.rarity !== b.rarity || a.rarity !== c.rarity) return false;
                if ([a, b, c].some(e => e.assignedRole !== null)) return false;
                const rarityIdx = _RARITY_ORDER.indexOf(a.rarity);
                if (rarityIdx >= _RARITY_ORDER.length - 1) return false; // can't merge legendary
                const targetRarity = _RARITY_ORDER[rarityIdx + 1];
                const cost = MERGE_COSTS[targetRarity];
                if (s.gold < cost) return false;
                const merged: Employee = {
                    id: `emp-${Date.now()}-${++_empGenSeq}`,
                    name: a.name, // first selected keeps their name
                    rarity: targetRarity,
                    xpByRole: {},   // starts fresh at the new rarity's base stats
                    assignedRole: null,
                };
                const remaining = s.employees.filter(e => e.id !== id1 && e.id !== id2 && e.id !== id3);
                set({ gold: s.gold - cost, employees: [...remaining, merged] });
                return true;
            },

            postJob: (role: Role) => {
                const s = get();
                const cost = JOB_POSTING_COSTS[role];
                if (!cost) return false;
                if (s.postedJobs[role]) return false;
                if (s.gold < cost) return false;
                set({ gold: s.gold - cost, postedJobs: { ...s.postedJobs, [role]: true } });
                return true;
            },

            refreshDraftPool: () => {
                const s = get();
                const isInitial = s.draftPool.length === 0;
                if (!isInitial && s.gold < s.draftPoolRefreshCost) return false;
                const tavernLevel = s.npcLevels.tavernKeeper;
                const poolSize = tavernLevel >= 4 ? 6 : tavernLevel >= 2 ? 4 : 2;
                const maxRarity: Rarity =
                    tavernLevel >= 4 ? 'legendary' : tavernLevel >= 3 ? 'epic' : tavernLevel >= 2 ? 'rare' : 'uncommon';
                set({
                    gold: isInitial ? s.gold : s.gold - s.draftPoolRefreshCost,
                    draftPool: _generateDraftPool(maxRarity, poolSize),
                });
                return true;
            },

            assignEmployee: (employeeId: string, role: Role) => {
                const s = get();
                const emp = s.employees.find(e => e.id === employeeId);
                if (!emp || emp.assignedRole !== null) return false;
                if (countAssigned(s.employees, role) >= (s.roleSlots[role] ?? DEFAULT_ROLE_SLOTS[role])) return false;
                set({ employees: s.employees.map(e => e.id === employeeId ? { ...e, assignedRole: role } : e) });
                return true;
            },

            unassignEmployee: (employeeId: string) => {
                set(s => ({ employees: s.employees.map(e => e.id === employeeId ? { ...e, assignedRole: null } : e) }));
            },

            buyRoleSlot: (role: Role) => {
                const s = get();
                const current = s.roleSlots[role] ?? DEFAULT_ROLE_SLOTS[role];
                const extra = current - DEFAULT_ROLE_SLOTS[role];
                const costs = ROLE_SLOT_COSTS[role];
                if (extra >= costs.length) return false;
                const cost = costs[extra];
                if (s.gold < cost) return false;
                set({ gold: s.gold - cost, roleSlots: { ...s.roleSlots, [role]: current + 1 } });
                return true;
            },

            loadFurnace: () => {
                set((s) => {
                    if (!s.hasFurnace) return s;
                    const space = FURNACE_CAPACITY - s.furnaceFilled;
                    if (space <= 0 || s.goldAtMine <= 0) return s;
                    const transfer = Math.min(s.goldAtMine, space);
                    return { goldAtMine: s.goldAtMine - transfer, furnaceFilled: s.furnaceFilled + transfer };
                });
            },

            toggleFurnace: () => {
                set((s) => {
                    if (!s.hasFurnace) return s;
                    if (!s.furnaceRunning && s.furnaceFilled <= 0) return s; // can't start empty
                    return { furnaceRunning: !s.furnaceRunning };
                });
            },

            collectBars: () => {
                // Pull finished bars from the furnace into mine stock (goldBarsAtMine).
                set((s) => {
                    if (s.furnaceBars <= 0) return s;
                    return { goldBarsAtMine: s.goldBarsAtMine + s.furnaceBars, furnaceBars: 0 };
                });
            },

            certifyBars: () => {
                const s = get();
                if (!s.storyNPCs.assayerArrived) return false;
                if (s.gold < CERT_FEE) return false;
                if (s.goldBarsAtMine < 0.001) return false;
                set({ gold: s.gold - CERT_FEE, goldBarsCertified: s.goldBarsCertified + s.goldBarsAtMine, goldBarsAtMine: 0 });
                return true;
            },

            sellBars: () => {
                set((s) => {
                    if (s.goldBars < 0.001) return s;
                    return {
                        gold: s.gold + s.goldBars,
                        runGoldMined: s.runGoldMined + s.goldBars,
                        goldBars: 0,
                    };
                });
            },

            buyUpgrade: (upgrade: string) => {
                const s = get();

                // Worker hiring removed — handled by Hiring Hall (#113)
                const smithLevel = s.npcLevels.blacksmith ?? 0;
                if (upgrade === 'betterShovel') {
                    const tier = s.scoopPower - 1; // 0-indexed current tier
                    if (tier >= getEffectiveMaxToolTier(smithLevel)) return false;
                    const cost = SHOVEL_TIER_COSTS[tier];
                    if (s.gold >= cost) {
                        set({
                            gold: s.gold - cost,
                            scoopPower: s.scoopPower + 1,
                        });
                        return true;
                    }
                } else if (upgrade === 'betterPan') {
                    const tier = s.panPower - 1; // 0-indexed current tier
                    if (tier >= getEffectiveMaxToolTier(smithLevel)) return false;
                    const cost = PAN_TIER_COSTS[tier];
                    if (s.gold >= cost) {
                        set({
                            gold: s.gold - cost,
                            panPower: s.panPower + 1,
                        });
                        return true;
                    }
                } else if (upgrade === 'betterSluice') {
                    const cost = getUpgradeCost('betterSluice', s.sluiceGear - 1);
                    if (s.gold >= cost && s.hasSluiceBox) {
                        set({
                            gold: s.gold - cost,
                            sluiceGear: s.sluiceGear + 1,
                        });
                        return true;
                    }
                } else if (upgrade === 'betterFurnace') {
                    const cost = getUpgradeCost('betterFurnace', s.furnaceGear - 1);
                    if (s.gold >= cost && s.hasFurnace) {
                        set({
                            gold: s.gold - cost,
                            furnaceGear: s.furnaceGear + 1,
                        });
                        return true;
                    }
                } else if (upgrade === 'sluiceBox') {
                    const cost = EQUIPMENT.sluiceBox.cost;
                    if (s.gold >= cost && !s.hasSluiceBox) {
                        set({ gold: s.gold - cost, hasSluiceBox: true });
                        get().addToast('🚿 Sluice Box purchased! Sluice Operators now available.', 'success');
                        return true;
                    }
                } else if (upgrade === 'furnace') {
                    const cost = EQUIPMENT.furnace.cost;
                    if (s.gold >= cost && !s.hasFurnace) {
                        set({ gold: s.gold - cost, hasFurnace: true });
                        get().addToast('⚗️ Furnace purchased! Furnace Operators now available.', 'success');
                        return true;
                    }
                } else if (upgrade === 'bucketUpgrade') {
                    if (s.bucketUpgrades >= getEffectiveMaxGearLevel(smithLevel)) return false;
                    const cost = BUCKET_UPGRADE_COSTS[s.bucketUpgrades];
                    if (s.gold >= cost) {
                        set({ gold: s.gold - cost, bucketUpgrades: s.bucketUpgrades + 1 });
                        return true;
                    }
                } else if (upgrade === 'panCapUpgrade') {
                    if (s.panCapUpgrades >= getEffectiveMaxGearLevel(smithLevel)) return false;
                    const cost = PAN_CAP_UPGRADE_COSTS[s.panCapUpgrades];
                    if (s.gold >= cost) {
                        set({ gold: s.gold - cost, panCapUpgrades: s.panCapUpgrades + 1 });
                        return true;
                    }
                } else if (upgrade === 'panSpeedUpgrade') {
                    if (s.panSpeedUpgrades >= getEffectiveMaxGearLevel(smithLevel)) return false;
                    const cost = PAN_SPEED_UPGRADE_COSTS[s.panSpeedUpgrades];
                    if (s.gold >= cost) {
                        set({ gold: s.gold - cost, panSpeedUpgrades: s.panSpeedUpgrades + 1 });
                        return true;
                    }
                } else if (upgrade === 'metalDetector') {
                    const cost = EQUIPMENT.metalDetector.cost;
                    if (s.gold >= cost && !s.hasMetalDetector) {
                        set({ gold: s.gold - cost, hasMetalDetector: true });
                        get().addToast('🔍 Metal Detector purchased!', 'success');
                        return true;
                    }
                } else if (upgrade === 'motherlode') {
                    const cost = EQUIPMENT.motherlode.cost;
                    if (s.gold >= cost && s.hasMetalDetector && !s.hasMotherlode) {
                        set({ gold: s.gold - cost, hasMotherlode: true });
                        get().addToast('💎 Motherlode Upgrade installed!', 'success');
                        return true;
                    }
                }

                return false;
            },

            // Heavy equipment — purchased from Blacksmith with gold bars (v1.31)
            buyHeavyEquipment: (item: 'excavator' | 'washplant') => {
                const s = get();
                if (item === 'excavator') {
                    if (s.hasExcavator) return false;
                    if (s.goldBars < EXCAVATOR_COST_BARS) return false;
                    set({ goldBars: s.goldBars - EXCAVATOR_COST_BARS, hasExcavator: true });
                    get().addToast('🚜 Excavator delivered! Send the trader for fuel to run it at ×3 mining.', 'success');
                    return true;
                }
                if (item === 'washplant') {
                    if (s.hasWashplant) return false;
                    if (s.goldBars < WASHPLANT_COST_BARS) return false;
                    set({ goldBars: s.goldBars - WASHPLANT_COST_BARS, hasWashplant: true });
                    get().addToast('🏭 Wash Plant installed! Send the trader for fuel for ×2.5 sluice throughput.', 'success');
                    return true;
                }
                return false;
            },

            // Trader fuel runs (v1.31)
            sendTraderForFuel: () => {
                const s = get();
                if (s.traderFuelTripTicks > 0) return false; // already on a run
                if (s.fuelTank >= FUEL_TANK_CAP) return false; // tank full
                if (s.gold < TRADER_FUEL_COST) return false;
                set({ gold: s.gold - TRADER_FUEL_COST, traderFuelTripTicks: 1 });
                return true;
            },

            // fireWorker removed — role assignment handled by #114

            addToast: (message, type = 'info') => {
                const id = ++_toastId;
                set((s) => {
                    const trimmed = s.toasts.length >= 4 ? s.toasts.slice(1) : s.toasts;
                    return { toasts: [...trimmed, { id, message, type }] };
                });
                setTimeout(() => {
                    get().dismissToast(id);
                }, 4000);
            },

            dismissToast: (id) => {
                set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
            },

            addFloatingNumber: (resource, amount) => {
                const id = ++_floatId;
                set((s) => ({ floatingNumbers: [...s.floatingNumbers, { id, resource, amount }] }));
                setTimeout(() => {
                    set((s) => ({ floatingNumbers: s.floatingNumbers.filter((f) => f.id !== id) }));
                }, 1200);
            },

            setDarkMode: (dark: boolean) => {
                set({ darkMode: dark });
                if (dark) {
                    document.documentElement.classList.add('dark');
                } else {
                    document.documentElement.classList.remove('dark');
                }
            },

            setLastSeenChangelogVersion: (version: string) => {
                set({ lastSeenChangelogVersion: version });
            },

            toggleDevMode: () => set((s) => ({ devMode: !s.devMode, devLogs: [] })),

            selectCommission: (npcId: NPCId | null) => {
                const s = get();
                let newNpcLevels = s.npcLevels;
                if (npcId !== null) {
                    const currentLevel = s.npcLevels[npcId] ?? 0;
                    if (currentLevel < 1) return false;
                    newNpcLevels = { ...s.npcLevels, [npcId]: currentLevel + 1 };
                }

                set({
                    npcLevels: newNpcLevels,
                    pendingCommission: npcId,
                    // Permanent — keep and update
                    timePlayed: s.timePlayed,
                    darkMode: s.darkMode,
                    timeScale: s.timeScale,
                    totalGoldExtracted: s.totalGoldExtracted,
                    seasonNumber: s.seasonNumber + 1,
                    storyNPCs: s.storyNPCs,
                    roleSlots: s.roleSlots,
                    postedJobs: {},
                    // Reset run fields; trader head-start grants opening gold (delivered to wallet)
                    gold: getTraderHeadStart(newNpcLevels.trader ?? 0),
                    goldAtMine: 0,
                    isPaused: false,
                    tickCount: 0,
                    location: 'mine',
                    bucketFilled: 0,
                    panFilled: 0,
                    dirt: 0,
                    paydirt: 0,
                    employees: [],
                    carts: 0,
                    hasSluiceBox: false,
                    hasFurnace: false,
                    scoopPower: 1,
                    sluicePower: 1,
                    panPower: 1,
                    sluiceGear: 1,
                    furnaceGear: 1,
                    unlockedPanning: false,
                    unlockedTown: false,
                    runGoldMined: 0,
                    bucketUpgrades: 0,
                    panCapUpgrades: 0,
                    panSpeedUpgrades: 0,
                    vehicleTier: 0,
                    cargoUpgrades: 0,
                    isTraveling: false,
                    travelProgress: 0,
                    travelDestination: 'mine' as const,
                    driverTripTicks: 0,
                    sluiceBoxFilled: 0,
                    minersMossFilled: 0,
                    mossLockedForFill: false,
                    richDirtInBucket: 0,
                    richDirtInSluice: 0,
                    hasMetalDetector: false,
                    hasMotherlode: false,
                    detectProgress: 0,
                    detectTarget: 0,
                    patchActive: false,
                    patchRemaining: 0,
                    patchCapacity: 0,
                    furnaceFilled: 0,
                    furnaceRunning: false,
                    furnaceBars: 0,
                    goldBars: 0,
                    driverCarryingFlakes: 0,
                    driverCarryingBars: 0,
                    goldBarsCertified: 0,
                    _accumulator: 0,
                    toasts: [],
                    floatingNumbers: [],
                    hasExcavator: false,
                    hasWashplant: false,
                    fuelTank: 0,
                    traderFuelTripTicks: 0,
                });
                return true;
            },

            _fixedTick: () => {
                let townJustUnlocked = false;
                let panningJustUnlocked = false;
                let deliveredOnArrival = 0;
                let leftAtMine = 0;
                const devEvents: string[] = [];
                const npcArrivals: string[] = [];
                const levelUps: string[] = [];

                set((s) => {
                    // Increment time played each tick
                    const newTimePlayed = s.timePlayed + 1;

                    // Determine bucket/pan capacity and idle state
                    const bucketCap = getEffectiveBucketCapacity(s.bucketUpgrades);
                    const panCap = getEffectivePanCapacity(s.panCapUpgrades);
                    const minersIdle = s.bucketFilled >= bucketCap;   // bucket full → miners blocked
                    const prospectsIdle = s.panFilled <= 0;             // pan empty → prospectors blocked

                    // Stat-driven worker power (zero when idle)
                    const miningPower = minersIdle ? 0 : getAssignedPower(s.employees, 'miner');
                    const prospectorPower = prospectsIdle ? 0 : getAssignedPower(s.employees, 'prospector');
                    const sluiceOpPower = getAssignedPower(s.employees, 'sluiceOperator');
                    const hasActiveHauler = countAssigned(s.employees, 'hauler') > 0;
                    const hasActiveFurnaceOp = countAssigned(s.employees, 'furnaceOperator') > 0;
                    const detectorPower = getAssignedPower(s.employees, 'detectorOperator');
                    const certifierPower = s.npcLevels.assayer >= 2
                        ? getAssignedPower(s.employees, 'certifier') : 0;
                    // Trader fuel run: increment ticks; deposit fuel when round-trip completes
                    let newFuelTank = s.fuelTank;
                    let newTraderFuelTripTicks = s.traderFuelTripTicks;
                    if (newTraderFuelTripTicks > 0) {
                        newTraderFuelTripTicks++;
                        if (newTraderFuelTripTicks >= 2 * getTravelDurationTicks(s.vehicleTier)) {
                            newFuelTank = Math.min(FUEL_TANK_CAP, newFuelTank + TRADER_FUEL_AMOUNT);
                            newTraderFuelTripTicks = 0;
                        }
                    }
                    // Teamster automation: auto-send for fuel when tank < 40% and no run in progress
                    const teamsterPower = getAssignedPower(s.employees, 'teamster');
                    let teamsterFuelCost = 0;
                    if (teamsterPower > 0 && newTraderFuelTripTicks === 0
                            && newFuelTank < FUEL_TANK_CAP * 0.4 && newFuelTank < FUEL_TANK_CAP
                            && s.gold >= TRADER_FUEL_COST) {
                        newTraderFuelTripTicks = 1;
                        teamsterFuelCost = TRADER_FUEL_COST;
                    }

                    // Excavator multiplier: ×3 dirt rate when fueled
                    const excavatorActive = s.hasExcavator && newFuelTank > 0;
                    const excavatorMult = excavatorActive ? EXCAVATOR_MINE_MULT : 1.0;
                    if (excavatorActive && miningPower > 0) {
                        newFuelTank = Math.max(0, newFuelTank - EXCAVATOR_FUEL_RATE / 60);
                    }

                    // Washplant multiplier applied later in sluice drain (flag for use below)
                    const washplantActive = s.hasWashplant && newFuelTank > 0;

                    // Automation: miners fill the bucket
                    const dirtPerTick = (miningPower * MINER_DIRT_RATE * excavatorMult) / 60;
                    let newBucketFilled = s.bucketFilled;
                    let newPanFilled = s.panFilled;
                    let newSluiceBoxFilled = s.sluiceBoxFilled;
                    let newMinersMossFilled = s.minersMossFilled;
                    let newRichDirtInSluice = s.richDirtInSluice;
                    let newRichDirtInBucketForAutoEmpty = s.richDirtInBucket; // tracks auto-empty transfers

                    // Sluice box drain: dirt drains over time, concentrated paydirt collects in miner's moss
                    // Moss must be fully emptied before it can accept more fill (batch cycle)
                    let newMossLockedForFill = s.mossLockedForFill;
                    if (newMinersMossFilled === 0) newMossLockedForFill = false;
                    if (s.hasSluiceBox) {
                        const sluiceCap = panCap; // sluice capacity = pan capacity
                        if (newSluiceBoxFilled > 0 && newMinersMossFilled < sluiceCap && !newMossLockedForFill) {
                            const richRatio = newSluiceBoxFilled > 0 ? Math.min(1, newRichDirtInSluice / newSluiceBoxFilled) : 0;
                            const effectiveConversion = richRatio * RICH_CONVERSION_RATIO + (1 - richRatio) * SLUICE_CONVERSION_RATIO;
                            // Sluice operators speed up the drain rate; washplant adds multiplier
                            const washplantMult = washplantActive ? WASHPLANT_SLUICE_MULT : 1.0;
                            const drainPerTick = (SLUICE_DRAIN_RATE * (1 + sluiceOpPower * SLUICE_DRAIN_BOOST_RATE) * washplantMult) / 60;
                            // Don't drain more than moss can absorb (via conversion ratio)
                            const maxDrain = Math.min(newSluiceBoxFilled, (sluiceCap - newMinersMossFilled) / effectiveConversion);
                            const actualDrain = Math.min(drainPerTick, maxDrain);
                            newSluiceBoxFilled = Math.max(0, newSluiceBoxFilled - actualDrain);
                            newRichDirtInSluice = Math.max(0, newRichDirtInSluice - actualDrain * richRatio);
                            newMinersMossFilled = Math.min(newMinersMossFilled + actualDrain * effectiveConversion, sluiceCap);
                            if (newMinersMossFilled >= sluiceCap) newMossLockedForFill = true;
                        }
                    }

                    // Washplant fuel drain (only when actively processing sluice)
                    if (washplantActive && s.hasSluiceBox && s.sluiceBoxFilled > 0) {
                        newFuelTank = Math.max(0, newFuelTank - WASHPLANT_FUEL_RATE / 60);
                    }

                    // Auto-empty: always if upgrade owned, otherwise only when miners are active
                    if (s.hasSluiceBox) {
                        // Sluice path: bucket → sluice when full bucket fits in remaining space
                        if (s.bucketFilled >= bucketCap && newSluiceBoxFilled + s.bucketFilled <= panCap && (hasActiveHauler || dirtPerTick > 0)) {
                            newSluiceBoxFilled += s.bucketFilled;
                            newRichDirtInSluice += newRichDirtInBucketForAutoEmpty;
                            newRichDirtInBucketForAutoEmpty = 0;
                            newBucketFilled = 0;
                        }
                    } else {
                        // Direct pan path: entire bucket must fit
                        if (s.bucketFilled >= bucketCap && newPanFilled + s.bucketFilled <= panCap && (hasActiveHauler || dirtPerTick > 0)) {
                            newPanFilled += s.bucketFilled;
                            newRichDirtInBucketForAutoEmpty = 0;
                            newBucketFilled = 0;
                        }
                    }

                    // Sluice workers auto-clean moss → pan only once the moss is full
                    if (s.hasSluiceBox && sluiceOpPower > 0 && newMinersMossFilled >= panCap && newPanFilled < panCap) {
                        const spaceInPan = panCap - newPanFilled;
                        const transferred = Math.min(newMinersMossFilled, spaceInPan);
                        newMinersMossFilled -= transferred;
                        newPanFilled += transferred;
                    }

                    // Detector workers advance detection progress automatically
                    let newDetectProgress = s.detectProgress;
                    let newDetectTarget = s.detectTarget;
                    let newPatchActive = s.patchActive;
                    let newPatchRemaining = s.patchRemaining;
                    let newPatchCapacity = s.patchCapacity;
                    if (s.hasMetalDetector && detectorPower > 0 && !s.patchActive) {
                        const progressGain = (detectorPower * DETECTOR_PROGRESS_RATE) / 60;
                        // Roll a target if not started yet
                        if (newDetectTarget === 0) {
                            newDetectTarget = Math.floor(Math.random() * (DETECT_TARGET_MAX - DETECT_TARGET_MIN + 1)) + DETECT_TARGET_MIN;
                        }
                        newDetectProgress += progressGain;
                        if (newDetectProgress >= newDetectTarget) {
                            const baseCapacity = Math.floor(Math.random() * (PATCH_CAPACITY_MAX - PATCH_CAPACITY_MIN + 1)) + PATCH_CAPACITY_MIN;
                            const isMotherlode = s.hasMotherlode && Math.random() < MOTHERLODE_CHANCE;
                            const capacity = isMotherlode ? baseCapacity * 3 : baseCapacity;
                            newPatchActive = true;
                            newPatchRemaining = capacity;
                            newPatchCapacity = capacity;
                            newDetectProgress = 0;
                            newDetectTarget = 0;
                        }
                    }

                    // Miners fill bucket — prioritize active patch (rich dirt) over regular dirt
                    let newRichDirtInBucket = newRichDirtInBucketForAutoEmpty;
                    if (dirtPerTick > 0 && newBucketFilled < bucketCap) {
                        const spaceInBucket = bucketCap - newBucketFilled;
                        const actualGain = Math.min(dirtPerTick, spaceInBucket);
                        if (newPatchActive && newPatchRemaining > 0) {
                            const richGain = Math.min(actualGain, newPatchRemaining);
                            newPatchRemaining -= richGain;
                            if (newPatchRemaining <= 0) newPatchActive = false;
                            newRichDirtInBucket = Math.min(newRichDirtInBucket + richGain, bucketCap);
                        }
                        newBucketFilled = Math.min(newBucketFilled + actualGain, bucketCap);
                    }
                    // Unlock panning when bucket fills via miners (mirrors manual scoopDirt unlock)
                    if (!s.unlockedPanning && newBucketFilled >= bucketCap) panningJustUnlocked = true;

                    let goldGained = 0;

                    // Prospectors consume from the pan progress bar and produce gold
                    if (prospectorPower > 0 && newPanFilled > 0) {
                        // Calculate extraction rate from employees (gear multiplies the bonus)
                        let extractionRate = BASE_EXTRACTION;
                        extractionRate += sluiceOpPower * SLUICE_EXTRACTION_RATE * s.sluiceGear;
                        extractionRate = Math.min(extractionRate, MAX_EXTRACTION_RATE);

                        // panRate is intentionally independent of extractionRate — sluice operators boost
                        // gold yield per unit consumed, not how fast dirt is consumed.
                        const panRate = (prospectorPower * PROSPECTOR_PAN_RATE * (1 + 0.2 * s.panSpeedUpgrades)) / 60;
                        const panConsumed = Math.min(newPanFilled, panRate);
                        // Paydirt (from sluice) yields more gold per unit than raw dirt
                        const paydirtMultiplier = s.hasSluiceBox ? PAYDIRT_YIELD_MULTIPLIER : 1;

                        newPanFilled -= panConsumed;
                        goldGained = panConsumed * extractionRate * paydirtMultiplier;
                    }

                    // Unlock town the first time gold is panned (auto or manual)
                    if (!s.unlockedTown && (goldGained > 0 || s.goldAtMine > 0)) {
                        townJustUnlocked = true;
                    }

                    // Player travel progress
                    let newIsTraveling = s.isTraveling;
                    let newTravelProgress = s.travelProgress;
                    let newLocation = s.location;
                    let arrivedAtTown = false;

                    if (s.isTraveling) {
                        const travelDuration = getTravelDurationTicks(s.vehicleTier);
                        newTravelProgress = s.travelProgress + 1;
                        if (newTravelProgress >= travelDuration) {
                            newLocation = s.travelDestination;
                            newIsTraveling = false;
                            newTravelProgress = 0;
                            if (newLocation === 'town') {
                                arrivedAtTown = true;
                                if (!s.unlockedTown) townJustUnlocked = true;
                            }
                        }
                    }

                    // Driver round-trip: load bars (from mine) first, then flakes; deposit to town stock
                    let driverLoadedFlakes = 0;
                    let newDriverCarryingFlakes = s.driverCarryingFlakes;
                    let newDriverCarryingBars = s.driverCarryingBars;
                    let driverDepositedGold = 0;   // flakes → gold wallet (with haul fee)
                    let driverDepositedBars = 0;   // bars → goldBars at town (full value)
                    let newDriverTripTicks = s.driverTripTicks;
                    let newGoldBarsAtMine = s.goldBarsAtMine;

                    const driverPower = getAssignedPower(s.employees, 'driver');
                    if (driverPower > 0) {
                        const tripDuration = getTravelDurationTicks(s.vehicleTier);
                        const capacity = getDriverCapacity(driverPower, s.vehicleTier, s.cargoUpgrades);

                        if (newDriverTripTicks === 0 && !arrivedAtTown) {
                            // Driver is idle — prioritize bars from mine, fill remaining with flakes
                            const availableBars = newGoldBarsAtMine;
                            const availableFlakes = s.goldAtMine + goldGained;
                            const barsToLoad = Math.min(Math.max(0, availableBars), capacity);
                            const flakesToLoad = Math.min(Math.max(0, availableFlakes), capacity - barsToLoad);
                            if (barsToLoad > 0 || flakesToLoad > 0) {
                                driverLoadedFlakes = flakesToLoad;
                                newDriverCarryingBars = barsToLoad;
                                newDriverCarryingFlakes = flakesToLoad;
                                newGoldBarsAtMine -= barsToLoad;
                                newDriverTripTicks = 1;
                            }
                        } else {
                            newDriverTripTicks++;
                            // ">=" so that buying a faster vehicle mid-trip cannot skip the arrival
                            if (newDriverTripTicks >= tripDuration && (newDriverCarryingBars > 0 || newDriverCarryingFlakes > 0)) {
                                // Arrived at town — bars go to goldBars (full value); flakes lose haul fee
                                driverDepositedBars = newDriverCarryingBars;
                                driverDepositedGold = newDriverCarryingFlakes * (1 - FLAKES_HAUL_FEE);
                                if (s.devMode) devEvents.push(`[${s.tickCount}] Driver deposited bars: ${driverDepositedBars.toFixed(2)}oz → goldBars, flakes: ${driverDepositedGold.toFixed(2)}oz → gold`);
                                newDriverCarryingBars = 0;
                                newDriverCarryingFlakes = 0;
                            }
                            if (newDriverTripTicks >= tripDuration * 2) {
                                newDriverTripTicks = 0;
                            }
                        }
                    }

                    // Furnace: smelt tick and worker automation
                    let autoFurnaceLoad = 0;
                    let newFurnaceFilled = s.furnaceFilled;
                    let newFurnaceRunning = s.furnaceRunning;
                    let newFurnaceBars = s.furnaceBars;
                    const newGoldBars = s.goldBars; // bars at town — not changed by furnace

                    if (s.hasFurnace) {
                        // Furnace worker automation: auto-load, auto-start, auto-collect
                        if (hasActiveFurnaceOp) {
                            // Auto-load: move gold flakes from mine stock → furnaceFilled.
                            // Not on the tick the player reaches town: those flakes were just sold.
                            const goldAvailable = s.goldAtMine + goldGained - driverLoadedFlakes;
                            if (!arrivedAtTown && goldAvailable > 0 && newFurnaceFilled < FURNACE_CAPACITY) {
                                const space = FURNACE_CAPACITY - newFurnaceFilled;
                                const autoTransfer = Math.min(goldAvailable, space);
                                newFurnaceFilled += autoTransfer;
                                autoFurnaceLoad = autoTransfer;
                            }
                            // Auto-start: if furnace has content and isn't running, start it
                            if (newFurnaceFilled > 0 && !newFurnaceRunning) {
                                newFurnaceRunning = true;
                            }
                            // Auto-collect: move furnaceBars → goldBarsAtMine
                            if (newFurnaceBars > 0) {
                                newGoldBarsAtMine += newFurnaceBars;
                                newFurnaceBars = 0;
                            }
                        }

                        // Smelt tick: drain furnaceFilled → furnaceBars
                        if (newFurnaceRunning && newFurnaceFilled > 0) {
                            const smeltPerTick = (SMELT_RATE_BASE * s.furnaceGear) / 60;
                            const actualSmelt = Math.min(newFurnaceFilled, smeltPerTick);
                            newFurnaceFilled -= actualSmelt;
                            newFurnaceBars += actualSmelt;
                            if (newFurnaceFilled <= 0) {
                                newFurnaceFilled = 0;
                                newFurnaceRunning = false;
                            }
                        }
                    }

                    // Certifier automation (#125): auto-certify mine bars on a power-scaled cycle
                    let newGoldBarsCertified = s.goldBarsCertified;
                    let certFeeCharged = 0;
                    if (certifierPower > 0 && s.hasFurnace && newGoldBarsAtMine >= 0.001) {
                        const certCycle = Math.max(30, Math.floor(120 / certifierPower));
                        if (s.tickCount % certCycle === 0 && s.gold >= CERT_FEE) {
                            certFeeCharged = CERT_FEE;
                            newGoldBarsCertified += newGoldBarsAtMine;
                            newGoldBarsAtMine = 0;
                        }
                    }

                    // Player arrives at town with one load; anything over capacity stays at the mine.
                    // Flakes and certified bars sell on arrival; raw bars move to goldBars (at town).
                    const flakesAtMine = Math.max(0, s.goldAtMine + goldGained - driverLoadedFlakes - autoFurnaceLoad);
                    const barsAtMine = Math.max(0, newGoldBarsAtMine);
                    const cargo = arrivedAtTown
                        ? loadCargo(getCarryCapacity(s.vehicleTier, s.cargoUpgrades), newGoldBarsCertified, barsAtMine, flakesAtMine)
                        : { certified: 0, bars: 0, flakes: 0 };
                    const travelDeliveredGold = cargo.flakes + cargo.certified * GOLD_BAR_CERTIFIED_BONUS;
                    if (arrivedAtTown) {
                        deliveredOnArrival = travelDeliveredGold;
                        leftAtMine = (flakesAtMine - cargo.flakes) + (barsAtMine - cargo.bars) + (newGoldBarsCertified - cargo.certified);
                    }

                    // ── NPC Arrival Triggers (#115) ───────────────────────────────────────
                    const newTotalGold = s.totalGoldExtracted + goldGained;
                    const newStoryNPCs = { ...s.storyNPCs };
                    const newNpcLevels = { ...s.npcLevels };

                    if (!newStoryNPCs.traderArrived && newTotalGold > 0) {
                        newStoryNPCs.traderArrived = true;
                        newNpcLevels.trader = 1;
                        npcArrivals.push('🏪 A wandering trader sets up camp near your claim...');
                    }
                    if (!newStoryNPCs.blacksmithArrived && newTotalGold > 0) {
                        newStoryNPCs.blacksmithArrived = true;
                        newNpcLevels.blacksmith = 1;
                        npcArrivals.push('🔨 A blacksmith has set up shop — tools and upgrades are available.');
                    }
                    if (!newStoryNPCs.tavernBuilt && newTotalGold >= 75) {
                        newStoryNPCs.tavernBuilt = true;
                        newNpcLevels.tavernKeeper = 1;
                        npcArrivals.push('🍺 Word spreads — a tavern keeper sets up where the workers gather.');
                    }
                    if (!newStoryNPCs.assayerArrived && s.hasFurnace) {
                        newStoryNPCs.assayerArrived = true;
                        newNpcLevels.assayer = 1;
                        npcArrivals.push('⚖️ An assayer has arrived — he can certify your gold bars.');
                    }
                    // ─────────────────────────────────────────────────────────────────────

                    // ── Employee XP Gain (#118) ───────────────────────────────────────────
                    const ROLE_DISPLAY: Record<Role, string> = {
                        miner: 'Miner', hauler: 'Hauler', prospector: 'Prospector',
                        sluiceOperator: 'Sluice Operator', driver: 'Driver',
                        furnaceOperator: 'Furnace Operator',
                        detectorOperator: 'Detector Operator', certifier: 'Certifier',
                        teamster: 'Teamster',
                    };
                    const newEmployees = s.employees.map(e => {
                        if (e.assignedRole === null) return e;
                        if (e.assignedRole === 'miner' && minersIdle) return e;
                        if (e.assignedRole === 'prospector' && prospectsIdle) return e;
                        if (e.assignedRole === 'certifier' && (s.npcLevels.assayer < 2 || !s.hasFurnace || newGoldBarsAtMine < 0.001)) return e;
                        const role = e.assignedRole;
                        const oldXp = e.xpByRole[role] ?? 0;
                        const oldLevel = getEmployeeLevel(oldXp, e.rarity);
                        if (oldLevel >= EMPLOYEE_LEVEL_CAPS[e.rarity]) return e;
                        const newXp = oldXp + EMPLOYEE_XP_RATE;
                        const newLevel = getEmployeeLevel(newXp, e.rarity);
                        if (newLevel > oldLevel) {
                            levelUps.push(`${e.name} reached Level ${newLevel} as ${ROLE_DISPLAY[role]}!`);
                        }
                        return { ...e, xpByRole: { ...e.xpByRole, [role]: newXp } };
                    });
                    // ─────────────────────────────────────────────────────────────────────

                    return {
                        tickCount: s.tickCount + 1,
                        timePlayed: newTimePlayed,
                        employees: newEmployees,
                        bucketFilled: newBucketFilled,
                        panFilled: newPanFilled,
                        sluiceBoxFilled: newSluiceBoxFilled,
                        minersMossFilled: newMinersMossFilled,
                        mossLockedForFill: newMossLockedForFill,
                        richDirtInBucket: newRichDirtInBucket,
                        richDirtInSluice: newRichDirtInSluice,
                        detectProgress: newDetectProgress,
                        detectTarget: newDetectTarget,
                        patchActive: newPatchActive,
                        patchRemaining: newPatchRemaining,
                        patchCapacity: newPatchCapacity,
                        dirt: s.dirt,
                        paydirt: s.paydirt,
                        // goldAtMine: earned but undelivered — grows with goldGained, shrinks when driver or player takes it
                        goldAtMine: flakesAtMine - cargo.flakes,
                        // gold: spendable wallet — grows only on delivery (travel or driver)
                        gold: s.gold + travelDeliveredGold + driverDepositedGold - certFeeCharged - teamsterFuelCost,
                        // goldBarsAtMine: bars at mine (furnace output) — hauled by the player or the driver
                        goldBarsAtMine: barsAtMine - cargo.bars,
                        // goldBars: bars at town — accumulate on delivery, sold manually
                        goldBars: newGoldBars + driverDepositedBars + cargo.bars,
                        goldBarsCertified: newGoldBarsCertified - cargo.certified,
                        furnaceFilled: newFurnaceFilled,
                        furnaceRunning: newFurnaceRunning,
                        furnaceBars: newFurnaceBars,
                        driverCarryingFlakes: newDriverCarryingFlakes,
                        driverCarryingBars: newDriverCarryingBars,
                        // runGoldMined: advances on gold wallet delivery (flakes + certified); bars counted on sell
                        runGoldMined: s.runGoldMined + travelDeliveredGold + driverDepositedGold,
                        totalGoldExtracted: s.totalGoldExtracted + goldGained,
                        isTraveling: newIsTraveling,
                        travelProgress: newTravelProgress,
                        location: newLocation,
                        storyNPCs: newStoryNPCs,
                        npcLevels: newNpcLevels,
                        unlockedPanning: s.unlockedPanning || panningJustUnlocked,
                        unlockedTown: s.unlockedTown || townJustUnlocked,
                        driverTripTicks: newDriverTripTicks,
                        fuelTank: newFuelTank,
                        traderFuelTripTicks: newTraderFuelTripTicks,
                        devLogs: s.devMode && devEvents.length > 0
                            ? [...devEvents, ...s.devLogs].slice(0, 100)
                            : s.devLogs,
                    };
                });

                if (townJustUnlocked) {
                    get().addToast('🏘️ Town unlocked — head there to sell your gold!', 'info');
                }
                if (deliveredOnArrival > 0) {
                    get().addToast(`💰 Sold ${deliveredOnArrival.toFixed(1)} oz to the Trader!`, 'success');
                }
                if (leftAtMine >= 0.05) {
                    get().addToast(`🎒 Full load — ${leftAtMine.toFixed(1)} oz is still at the mine`, 'info');
                }
                for (const msg of npcArrivals) {
                    get().addToast(msg, 'success');
                }
                for (const msg of levelUps) {
                    get().addToast(`⬆️ ${msg}`, 'success');
                }
            },

    })),
    {
        name: STORAGE_KEY,
        version: SCHEMA_VERSION,
        storage: createJSONStorage(() => window.localStorage),
        // Only persist these fields; exclude transient runtime helpers
        partialize: (state) => ({
            tickCount: state.tickCount,
            timeScale: state.timeScale,
            location: state.location,
            bucketFilled: state.bucketFilled,
            panFilled: state.panFilled,
            sluiceBoxFilled: state.sluiceBoxFilled,
            minersMossFilled: state.minersMossFilled,
            dirt: state.dirt,
            paydirt: state.paydirt,
            gold: state.gold,
            goldAtMine: state.goldAtMine,
            employees: state.employees,
            roleSlots: state.roleSlots,
            postedJobs: state.postedJobs,
            storyNPCs: state.storyNPCs,
            seasonNumber: state.seasonNumber,
            npcsRetained: state.npcsRetained,
            draftPool: state.draftPool,
            draftPoolRefreshCost: state.draftPoolRefreshCost,
            carts: state.carts,
            hasSluiceBox: state.hasSluiceBox,
            hasFurnace: state.hasFurnace,
            scoopPower: state.scoopPower,
            sluicePower: state.sluicePower,
            panPower: state.panPower,
            sluiceGear: state.sluiceGear,
            furnaceGear: state.furnaceGear,
            unlockedPanning: state.unlockedPanning,
            unlockedTown: state.unlockedTown,
            runGoldMined: state.runGoldMined,
            npcLevels: state.npcLevels,
            pendingCommission: state.pendingCommission,
            bucketUpgrades: state.bucketUpgrades,
            panCapUpgrades: state.panCapUpgrades,
            panSpeedUpgrades: state.panSpeedUpgrades,
            vehicleTier: state.vehicleTier,
            cargoUpgrades: state.cargoUpgrades,
            timePlayed: state.timePlayed,
            darkMode: state.darkMode,
            lastSeenChangelogVersion: state.lastSeenChangelogVersion,
            totalGoldExtracted: state.totalGoldExtracted,
            richDirtInBucket: state.richDirtInBucket,
            richDirtInSluice: state.richDirtInSluice,
            hasMetalDetector: state.hasMetalDetector,
            hasMotherlode: state.hasMotherlode,
            detectProgress: state.detectProgress,
            detectTarget: state.detectTarget,
            patchActive: state.patchActive,
            patchRemaining: state.patchRemaining,
            patchCapacity: state.patchCapacity,
            furnaceFilled: state.furnaceFilled,
            furnaceRunning: state.furnaceRunning,
            furnaceBars: state.furnaceBars,
            goldBarsAtMine: state.goldBarsAtMine,
            goldBars: state.goldBars,
            driverCarryingFlakes: state.driverCarryingFlakes,
            driverCarryingBars: state.driverCarryingBars,
            goldBarsCertified: state.goldBarsCertified,
            hasExcavator: state.hasExcavator,
            hasWashplant: state.hasWashplant,
            fuelTank: state.fuelTank,
            traderFuelTripTicks: state.traderFuelTripTicks,
        }),
        migrate: (persisted, fromVersion) => {
            try {
                return migrateToLatest(persisted, fromVersion ?? undefined);
            } catch (e) {
                console.warn("Migration failed; using default save.", e);
                return defaultSaveV43();
            }
        },
        onRehydrateStorage: ()=> (state) => {
            if (!state) return;
            // Ensure transient flags are sensible after load
            state.isPaused = false;
            state._accumulator = 0;
            state.isTraveling = false;
            state.travelProgress = 0;
            state.driverTripTicks = 0;
            state.floatingNumbers = [];
            // Return any gold the driver was carrying mid-trip back to mine stock
            if (state.driverCarryingFlakes > 0) {
                state.goldAtMine += state.driverCarryingFlakes;
                state.driverCarryingFlakes = 0;
            }
            if (state.driverCarryingBars > 0) {
                state.goldBarsAtMine += state.driverCarryingBars;
                state.driverCarryingBars = 0;
            }
            if (state.sluiceBoxFilled < 0) state.sluiceBoxFilled = 0;
            if (state.minersMossFilled < 0) state.minersMossFilled = 0;
            state.devMode = false;
            state.devLogs = [];
            // Apply persisted dark mode preference
            if (state.darkMode) {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }
        }
    }
    )
);

// React hook wrapper for the vanilla store
export function useGameStore<T>(selector: (state: GameState) => T): T {
    return useStore(gameStore, selector);
}