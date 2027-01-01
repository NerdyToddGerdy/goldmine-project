import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore, countAssigned, getEffectiveBucketCapacity, getSeasonGoal } from '../store/gameStore';
import { describeMineScene, getMineScene } from '../utils/mineScene';
import minerDigSrc from '../assets/miner-dig.png';

const INK = '#1c1208';
const WOOD = '#8b5a2b';
const DARK_WOOD = '#5c3a1c';
const CANVAS = '#f0e0b6';
const GOLD = '#ffd54a';
const IRON = '#3a3530';

/** The dig sheet's frame, cycling while the player scoops. Holds still if motion is reduced. */
function useDigFrame(digging: boolean) {
    const [frame, setFrame] = useState(0);
    useEffect(() => {
        if (!digging) { setFrame(0); return; }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setFrame(2); return; }
        const id = setInterval(() => setFrame((f) => (f + 1) % 4), 1000 / 6);
        return () => clearInterval(id);
    }, [digging]);
    return frame;
}

function Wheel({ x, y, r }: { x: number; y: number; r: number }) {
    return (
        <g stroke={INK} strokeWidth="2.500">
            <circle cx={x} cy={y} r={r} fill={WOOD} />
            <path d={`M${x - r} ${y}h${r * 2}M${x} ${y - r}v${r * 2}`} strokeWidth="1.200" />
            <circle cx={x} cy={y} r="2" fill={INK} />
        </g>
    );
}

function Tent({ x, y }: { x: number; y: number }) {
    return (
        <g stroke={INK} strokeWidth="1.500" strokeLinejoin="round">
            <path d={`M${x} ${y}l17 -24 17 24z`} fill={CANVAS} />
            <path d={`M${x + 17} ${y - 24}l-6 24h12z`} fill={DARK_WOOD} />
        </g>
    );
}

function Cactus({ x, y }: { x: number; y: number }) {
    return <path d={`M${x} ${y}v-38M${x} ${y - 16}h-9v-13M${x} ${y - 22}h9v-11`} stroke="#3f5a2c" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

/**
 * The claim, drawn as a frontier poster. It fills in as the player buys equipment,
 * hires crew and moves up through the seasons. The drawing runs past the 400-wide
 * viewBox on both sides so wide screens see more country instead of blank card.
 */
export function MineScene({ digging }: { digging: boolean }) {
    const state = useGameStore(useShallow((s) => ({
        bucketFilled: s.bucketFilled,
        bucketCapacity: getEffectiveBucketCapacity(s.bucketUpgrades),
        seasonNumber: s.seasonNumber,
        runGoldMined: s.runGoldMined,
        seasonGoal: getSeasonGoal(s.seasonNumber),
        scoopPower: s.scoopPower,
        bucketUpgrades: s.bucketUpgrades,
        panCapUpgrades: s.panCapUpgrades,
        panSpeedUpgrades: s.panSpeedUpgrades,
        unlockedPanning: s.unlockedPanning,
        unlockedTown: s.unlockedTown,
        hasSluiceBox: s.hasSluiceBox,
        hasMetalDetector: s.hasMetalDetector,
        hasFurnace: s.hasFurnace,
        hasExcavator: s.hasExcavator,
        hasWashplant: s.hasWashplant,
        vehicleTier: s.vehicleTier,
        crew: s.employees.length,
        miners: countAssigned(s.employees, 'miner'),
    })));
    const furnaceRunning = useGameStore((s) => s.furnaceRunning);
    const frame = useDigFrame(digging);
    const f = getMineScene(state);

    return (
        <div className="mine-scene">
            <svg role="img" aria-label={describeMineScene(f)} viewBox="0 0 400 252" preserveAspectRatio="xMidYMax meet" width="100%" height="100%">
                {/* Sky and poster sunburst */}
                <rect x="-600" y="-300" width="1600" height="600" fill="#f3d999" />
                <g fill="#eabd6c">
                    {Array.from({ length: 11 }, (_, i) => (
                        <path key={i} d="M230 150 211 -400h38z" transform={`rotate(${(i - 5) * 17} 230 150)`} />
                    ))}
                </g>
                <circle cx="230" cy="150" r="46" fill="#e08a3c" />
                <circle cx="230" cy="150" r="53" fill="none" stroke="#e08a3c" strokeWidth="2" />

                {/* Mesas */}
                <path d="M-600 165V128h420l15-24h70l12 24h40l18 24h145l14-38h62l10 22h30l16-36h58l14 40h36l12-18h200v63z" fill="#b5673a" />
                <path d="M-600 172v-14l520-2 80-10 70 16 90-6 110 10 90-18 80 14 560 2v8z" fill="#8f4a2a" />

                {/* Ground */}
                <rect x="-600" y="166" width="1600" height="140" fill="#d2a565" />
                <path d="M-600 196q300-8 640 0t960-2v110h-1600z" fill="#bd8a4e" />
                <path d="M150 176h40M250 184h24M330 172h30M-40 182h34M440 178h28" stroke="#8a5a2e" strokeWidth="2" strokeLinecap="round" />

                <Cactus x={-66} y={182} />
                <Cactus x={462} y={186} />
                {f.street && (
                    <g stroke={INK} strokeWidth="1.500">
                        <path d="M-190 172v-42h10v-8h22v8h10v42z" fill={WOOD} />
                        <path d="M-142 172v-34h38v34z" fill={CANVAS} />
                        <path d="M490 172v-38h8v-9h24v9h8v38z" fill={WOOD} />
                        <path d="M-177 172v-16h10v16M-128 172v-14h10v14M505 172v-15h10v15" fill={INK} />
                    </g>
                )}

                {/* The hill and its timbered entrance */}
                <path d="M-150 192q40-18 60-66 16-36 52-30 24-22 55-6 38 2 50 40 14 40 41 62z" fill="#6b4429" stroke={INK} strokeWidth="2" />
                <path d="M-40 130q20-8 38-6M50 108q22-4 38 8M-75 166q18-6 30-2" stroke="#8f6139" strokeWidth="3" fill="none" strokeLinecap="round" />
                {f.headframe && (
                    <g stroke={INK} strokeWidth="6" fill="none" strokeLinecap="round">
                        <path d="M14 92 34 34 54 92M22 70h24M28 52h12" />
                        <path d="M14 92 34 34 54 92M22 70h24M28 52h12" stroke={WOOD} strokeWidth="3" />
                        <circle cx="34" cy="32" r="8" strokeWidth="3" />
                    </g>
                )}
                <path d="M26 192v-52q2-14 30-14t30 14v52z" fill={INK} />
                <g fill={WOOD} stroke={INK} strokeWidth="1.500">
                    <path d="M22 134h9v58h-9zM81 134h9v58h-9z" />
                    <path d="M16 125h80v11H16z" />
                </g>
                {f.lantern && (
                    <g>
                        <circle cx="42" cy="149" r="11" fill={GOLD} opacity="0.35" />
                        <path d="M42 136v7" stroke={CANVAS} strokeWidth="1.500" />
                        <rect x="38" y="143" width="8" height="11" rx="2" fill={GOLD} stroke={INK} />
                    </g>
                )}

                {/* Rails out of the shaft */}
                <path d="M40 192 22 214M72 192l30 22M36 198h40M29 206h60" stroke={DARK_WOOD} strokeWidth="3" fill="none" />
                {f.mineCart && (
                    <g>
                        <path d="M42 189q6-11 14-7t16-2l4 9z" fill="#8a5a2e" stroke={INK} />
                        <path d="M38 188h42l-6 18H44z" fill={IRON} stroke={INK} strokeWidth="2" />
                        <circle cx="54" cy="184" r="2" fill={GOLD} />
                        <Wheel x={49} y={208} r={5} />
                        <Wheel x={69} y={208} r={5} />
                    </g>
                )}

                {/* Behind the miner: camp and heavy plant */}
                {f.cabin && (
                    <g stroke={INK} strokeWidth="1.500">
                        <path d="M408 172v-28h46v28z" fill={WOOD} />
                        <path d="M402 146l29-20 29 20z" fill={DARK_WOOD} />
                        <path d="M424 172v-18h13v18z" fill={INK} />
                        <path d="M408 153h16M437 153h17M408 162h16M437 162h17" />
                    </g>
                )}
                {f.waterTower && (
                    <g stroke={INK} strokeWidth="2">
                        <path d="M366 170l7-70M398 170l-7-70M370 140l24 14M394 140l-24 14" fill="none" />
                        <path d="M366 76h32v28h-32z" fill={WOOD} />
                        <path d="M362 77l20-13 20 13z" fill={DARK_WOOD} />
                        <path d="M366 88h32" fill="none" />
                    </g>
                )}
                {Array.from({ length: f.tents }, (_, i) => <Tent key={i} x={100 + i * 31} y={172 + (i % 2) * 3} />)}
                {f.washplant && (
                    <g stroke={INK} strokeWidth="1.500">
                        <path d="M316 172v-56M348 172v-44" strokeWidth="4" fill="none" />
                        <path d="M304 112h34v18h-34z" fill="#7d8c86" />
                        <path d="M336 124l36 30-6 8-36-30z" fill="#9aa8a0" />
                        <path d="M308 112l6-10h14l6 10z" fill={IRON} />
                    </g>
                )}
                {f.excavator && (
                    <g stroke={INK} strokeWidth="1.500" strokeLinejoin="round">
                        <path d="M262 166l18-42 26 18-7 7-17-10-10 29z" fill="#d9a514" />
                        <path d="M298 140l15 2-6 20-14-8z" fill={IRON} />
                        <path d="M232 152h34v18h-34zM236 136h18v16h-18z" fill="#d9a514" />
                        <path d="M240 140h10v9h-10z" fill="#9fc4c4" />
                        <rect x="228" y="168" width="46" height="11" rx="5.500" fill={IRON} />
                    </g>
                )}

                {/* Tool rack */}
                {f.tools > 0 && (
                    <g stroke={INK} strokeLinecap="round">
                        <path d="M98 192v-24M134 192v-24M96 172h40" stroke={DARK_WOOD} strokeWidth="3" />
                        {Array.from({ length: f.tools }, (_, i) => (
                            <g key={i} transform={`translate(${103 + i * 9} 192)`}>
                                <path d="M0 0l4-32" stroke={WOOD} strokeWidth="2.500" />
                                {i % 2 === 0
                                    ? <path d="M-4 0h8l-1-9h-6z" fill="#8d8a86" />
                                    : <path d="M-4-29q8-8 16-2" stroke={IRON} strokeWidth="3.500" fill="none" />}
                            </g>
                        ))}
                    </g>
                )}

                {/* Furnace */}
                {f.furnace && (
                    <g stroke={INK} strokeWidth="1.500">
                        <path d="M362 190v-40l8-8h20l8 8v40z" fill="#9c4a2c" />
                        <path d="M374 142v-22h12v22z" fill={IRON} />
                        <path d="M362 160h36M362 172h36M374 150v10M386 160v12" fill="none" />
                        <path d="M372 190v-10q8-9 16 0v10z" fill={furnaceRunning ? '#ff9d2e' : INK} />
                        {furnaceRunning && (
                            <g fill="#f7efdc" stroke="none" className="mine-smoke">
                                <circle cx="381" cy="110" r="6" /><circle cx="388" cy="98" r="8" /><circle cx="398" cy="84" r="10" />
                            </g>
                        )}
                    </g>
                )}

                {/* The miner */}
                <ellipse cx="172" cy="196" rx="30" ry="5" fill={INK} opacity="0.25" />
                <svg x="137" y="87" width="70" height="111" viewBox={`${frame * 185} 0 185 293`}>
                    <image href={minerDigSrc} width="740" height="293" />
                </svg>

                {/* Bucket, filling as you scoop */}
                <g stroke={INK} strokeWidth="2" strokeLinejoin="round">
                    <path d="M205 178q13-16 26 0" fill="none" />
                    <path d="M204 177h28l-4 23h-20z" fill={WOOD} />
                    {f.bucket > 0 && <path d={`M205 178q13 ${-16 * f.bucket} 26 0z`} fill="#6b4429" />}
                    <path d="M206 186h24M208 194h20" fill="none" />
                </g>

                {/* Spoil heap: gold shows as the season's earnings grow */}
                <path d={`M236 201q14 ${-10 - f.glints * 3} ${28 + f.glints} 0z`} fill="#6b4429" stroke={INK} strokeWidth="1.500" />
                {[[249, 197], [256, 196], [243, 199], [252, 192], [260, 199], [247, 189], [255, 186], [251, 182]].slice(0, f.glints).map(([x, y]) => (
                    <path key={`${x}-${y}`} d={`M${x} ${y - 3}l3 3-3 3-3-3z`} fill={GOLD} />
                ))}

                {f.detector && (
                    <g stroke={INK} strokeLinecap="round">
                        <path d="M118 198l16-26 8-2" strokeWidth="2.500" fill="none" />
                        <ellipse cx="116" cy="200" rx="10" ry="4" fill="#c9960c" strokeWidth="2" />
                        <path d="M105 195q-5 5 0 10M99 192q-8 8 0 16" stroke={CANVAS} strokeWidth="1.500" fill="none" />
                    </g>
                )}

                {/* Creek */}
                {f.creek && (
                    <g>
                        <path d="M-600 217q330-9 700-2t900-4v22q-400 8-800 2t-800 2z" fill="#4f8a8b" stroke={INK} strokeWidth="1.500" />
                        <path d="M60 224h30M170 222h22M300 225h34M430 221h20M-70 225h24" stroke="#cfe6df" strokeWidth="2" strokeLinecap="round" />
                        <path d="M196 213h22l-4 7h-14z" fill="#8d8a86" stroke={INK} strokeWidth="1.500" />
                    </g>
                )}
                {/* Near bank and road */}
                <path d={f.creek ? 'M-600 238q500-6 900-1t700-3v60h-1600z' : 'M-600 232h1600v70h-1600z'} fill="#a9764a" />
                {f.sluice && (
                    <g stroke={INK} strokeWidth="1.500" strokeLinejoin="round">
                        <path d="M272 180v36M312 192v26M345 204v18" stroke={DARK_WOOD} strokeWidth="4" fill="none" />
                        <path d="M264 172l92 31v11l-92-31z" fill={WOOD} />
                        <path d="M266 175l89 30" stroke="#8fc4c2" strokeWidth="3" fill="none" />
                        <path d="M282 178v9M300 184v9M318 190v9M336 196v9" fill="none" />
                    </g>
                )}

                {/* Road: signpost and vehicle */}
                {f.signpost && (
                    <g transform="translate(0 30)" stroke={INK} strokeWidth="1.500">
                        <path d="M378 214v-28" stroke={DARK_WOOD} strokeWidth="5" />
                        <path d="M359 180h31l8 7-8 7h-31z" fill={CANVAS} />
                        <text x="362" y="191" textLength="28" lengthAdjust="spacingAndGlyphs" fontFamily="Rye, serif" fontSize="10" fill={INK} stroke="none">TOWN</text>
                    </g>
                )}
                {f.vehicle === 1 && (
                    <g transform="translate(-10 22)" stroke={INK} strokeWidth="1.500" strokeLinejoin="round">
                        <path d="M292 205h34l-4 14h-26z" fill={WOOD} />
                        <path d="M326 210h12" strokeWidth="2.500" />
                        <path d="M336 204h22v11h-22zM354 208l6-16 5 3 7 5-3 4-6-3-3 9z" fill="#7a6a58" />
                        <path d="M360 192l-2-9 6 8M339 215v11M346 215v11M355 215v11" strokeWidth="3" />
                        <Wheel x={308} y={220} r={9} />
                    </g>
                )}
                {f.vehicle === 2 && (
                    <g transform="translate(-10 22)" stroke={INK} strokeWidth="1.500">
                        <path d="M292 199h32v20h-32z" fill={WOOD} />
                        <path d="M324 204h34v15h-34z" fill={IRON} />
                        <path d="M346 204v-18h9v18zM343 186h15" fill={IRON} />
                        <g fill="#f7efdc" stroke="none" opacity="0.9"><circle cx="352" cy="178" r="5" /><circle cx="361" cy="170" r="7" /></g>
                        <Wheel x={305} y={220} r={10} />
                        <Wheel x={348} y={222} r={8} />
                    </g>
                )}
                {f.vehicle === 3 && (
                    <g transform="translate(-10 22)" stroke={INK} strokeWidth="1.500" strokeLinejoin="round">
                        <path d="M288 196h44v23h-44z" fill="#4a6741" />
                        <path d="M332 190h18v29h-18zM350 204h15l3 15h-18z" fill="#9c3f24" />
                        <path d="M336 194h10v10h-10z" fill="#9fc4c4" />
                        <Wheel x={302} y={221} r={8} />
                        <Wheel x={355} y={221} r={8} />
                    </g>
                )}
            </svg>
        </div>
    );
}
