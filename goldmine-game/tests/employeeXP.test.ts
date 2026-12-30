import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    gameStore,
    getEmployeeLevel,
    getEmployeeRolePower,
    SKILL_BASE,
    SKILL_PER_LEVEL,
    EMPLOYEE_LEVEL_CAPS,
    EMPLOYEE_XP_RATE,
    FIXED_DT_MS,
    generateEmployee,
} from '../src/store/gameStore';
import type { Rarity } from '../src/store/schema';

beforeEach(() => {
    vi.stubGlobal('localStorage', { removeItem: vi.fn(), getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() });
    vi.stubGlobal('window', { localStorage: (globalThis as Record<string, unknown>).localStorage });
    vi.stubGlobal('document', { documentElement: { classList: { add: vi.fn(), remove: vi.fn() } } });
    gameStore.getState().hardResetSave();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

// ─── getEmployeeLevel ─────────────────────────────────────────────────────────

describe('getEmployeeLevel', () => {
    it('returns 0 for 0 XP', () => {
        expect(getEmployeeLevel(0, 'common')).toBe(0);
    });

    it('level 1 requires 10 XP', () => {
        expect(getEmployeeLevel(9, 'common')).toBe(0);
        expect(getEmployeeLevel(10, 'common')).toBe(1);
    });

    it('level 2 requires 40 XP', () => {
        expect(getEmployeeLevel(39, 'common')).toBe(1);
        expect(getEmployeeLevel(40, 'common')).toBe(2);
    });

    it('uses floor(sqrt(xp/10)) formula', () => {
        // level = floor(sqrt(xp/10))
        // level 3: floor(sqrt(90/10)) = floor(3) = 3 → needs xp=90
        expect(getEmployeeLevel(90, 'common')).toBe(3);
        expect(getEmployeeLevel(89, 'common')).toBe(2);
    });
});

// ─── EMPLOYEE_LEVEL_CAPS ──────────────────────────────────────────────────────

describe('EMPLOYEE_LEVEL_CAPS', () => {
    const expected: Record<Rarity, number> = {
        common: 10, uncommon: 15, rare: 20, epic: 25, legendary: 30,
    };

    for (const [rarity, cap] of Object.entries(expected) as [Rarity, number][]) {
        it(`${rarity} cap is ${cap}`, () => {
            expect(EMPLOYEE_LEVEL_CAPS[rarity]).toBe(cap);
        });
    }
});

describe('getEmployeeLevel cap enforcement', () => {
    it('never exceeds the rarity cap', () => {
        const highXp = 999_999;
        expect(getEmployeeLevel(highXp, 'common')).toBe(10);
        expect(getEmployeeLevel(highXp, 'uncommon')).toBe(15);
        expect(getEmployeeLevel(highXp, 'rare')).toBe(20);
        expect(getEmployeeLevel(highXp, 'epic')).toBe(25);
        expect(getEmployeeLevel(highXp, 'legendary')).toBe(30);
    });

    it('level exactly at cap is allowed', () => {
        // Common cap = 10; xp for level 10 = 10^2 * 10 = 1000
        expect(getEmployeeLevel(1000, 'common')).toBe(10);
        // xp above that is still capped at 10
        expect(getEmployeeLevel(1001, 'common')).toBe(10);
    });
});

// ─── XP gain per tick ─────────────────────────────────────────────────────────

describe('XP gain in _fixedTick', () => {
    it('assigned miner gains 1 XP per tick when bucket has space', () => {
        const emp = generateEmployee();
        emp.assignedRole = 'miner';
        emp.xpByRole = {};
        gameStore.setState({
            employees: [emp],
            gold: 9999,
            bucketFilled: 0,
        });

        gameStore.getState().stepSimulation(FIXED_DT_MS);

        const updated = gameStore.getState().employees[0];
        expect(updated.xpByRole['miner']).toBeCloseTo(EMPLOYEE_XP_RATE, 6);
    });

    it('idle miner (bucket full) does not gain XP', () => {
        const emp = generateEmployee();
        emp.assignedRole = 'miner';
        emp.xpByRole = {};
        const bucketCap = 10; // BUCKET_CAPACITY default
        gameStore.setState({
            employees: [emp],
            gold: 9999,
            bucketFilled: bucketCap, // bucket full → miners idle
            dustBucketSize: 0,
            bucketUpgrades: 0,
        });

        gameStore.getState().stepSimulation(FIXED_DT_MS);

        const updated = gameStore.getState().employees[0];
        expect(updated.xpByRole['miner'] ?? 0).toBe(0);
    });

    it('unassigned employee does not gain XP', () => {
        const emp = generateEmployee();
        emp.assignedRole = null;
        emp.xpByRole = {};
        gameStore.setState({ employees: [emp], gold: 9999 });

        gameStore.getState().stepSimulation(FIXED_DT_MS);

        const updated = gameStore.getState().employees[0];
        expect(Object.keys(updated.xpByRole)).toHaveLength(0);
    });

    it('XP does not exceed level cap for common (10 → xp=1000)', () => {
        const emp = generateEmployee();
        emp.rarity = 'common';
        emp.assignedRole = 'miner';
        // XP for level 10 (cap) = 10^2 * 10 = 1000; set to cap already
        emp.xpByRole = { miner: 1000 };
        gameStore.setState({ employees: [emp], gold: 9999, bucketFilled: 0 });

        gameStore.getState().stepSimulation(FIXED_DT_MS);

        const updated = gameStore.getState().employees[0];
        // should not gain XP past cap
        expect(updated.xpByRole['miner']).toBe(1000);
    });
});

// ─── XP preserved on reassignment ─────────────────────────────────────────────

describe('XP preserved on role reassignment', () => {
    it('unassigning does not clear XP', () => {
        const emp = generateEmployee();
        emp.assignedRole = 'miner';
        emp.xpByRole = { miner: 50 };
        gameStore.setState({ employees: [emp] });

        gameStore.getState().unassignEmployee(emp.id);

        const updated = gameStore.getState().employees[0];
        expect(updated.assignedRole).toBeNull();
        expect(updated.xpByRole['miner']).toBe(50);
    });

    it('assigning to a new role starts at 0 for that role, old XP preserved', () => {
        const emp = generateEmployee();
        emp.assignedRole = null;
        emp.xpByRole = { miner: 50 };
        gameStore.setState({
            employees: [emp],
            roleSlots: { miner: 5, hauler: 3, prospector: 5, sluiceOperator: 3, furnaceOperator: 2, detectorOperator: 2 },
        });

        gameStore.getState().assignEmployee(emp.id, 'hauler');

        const updated = gameStore.getState().employees[0];
        expect(updated.assignedRole).toBe('hauler');
        expect(updated.xpByRole['miner']).toBe(50);
        expect(updated.xpByRole['hauler'] ?? 0).toBe(0);
    });
});

// ─── getEmployeeRolePower ─────────────────────────────────────────────────────
// v1.33 replaced the brawn/dexterity/technical/hustle stats with one skill per role.

describe('getEmployeeRolePower', () => {
    const employee = (rarity: Rarity, xpByRole = {}) => ({ ...generateEmployee(), rarity, xpByRole });

    it('starts at ×1.0 for a common employee in every role', () => {
        const emp = employee('common');
        expect(getEmployeeRolePower(emp, 'miner')).toBe(1);
        expect(getEmployeeRolePower(emp, 'driver')).toBe(1);
    });

    it('starts higher for rarer employees', () => {
        const start = (r: Rarity) => getEmployeeRolePower(employee(r), 'miner');
        const all = (['common', 'uncommon', 'rare', 'epic', 'legendary'] as Rarity[]).map(start);
        expect(all).toEqual([...all].sort((a, b) => a - b));
        expect(new Set(all).size).toBe(5);
        expect(start('rare')).toBe(SKILL_BASE.rare);
    });

    it('grows with level in that role: a level 5 common miner is ×2.5', () => {
        // XP for level 5 = 5^2 * 10 = 250
        expect(getEmployeeRolePower(employee('common', { miner: 250 }), 'miner')).toBeCloseTo(2.5, 8);
    });

    it('experience in one role does not raise another', () => {
        const emp = employee('common', { miner: 90, prospector: 40 });
        expect(getEmployeeRolePower(emp, 'miner')).toBeCloseTo(1 + 3 * SKILL_PER_LEVEL, 8);
        expect(getEmployeeRolePower(emp, 'prospector')).toBeCloseTo(1 + 2 * SKILL_PER_LEVEL, 8);
        expect(getEmployeeRolePower(emp, 'hauler')).toBe(1);
    });
});
