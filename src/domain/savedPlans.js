export function savePlan(list, name, game, settings, opening, closing, id, now = Date.now()) {
    if (!game.plan)
        return list;
    const clean = name.trim() || 'Plan';
    const entry = {
        id,
        name: clean,
        savedAt: now,
        plan: structuredClone(game.plan),
        attendance: { ...game.attendance },
        settings: { ...settings },
        opening,
        closing,
    };
    // Saving under an existing name replaces that plan.
    const same = list.findIndex((p) => p.name.toLowerCase() === clean.toLowerCase());
    if (same >= 0)
        return list.map((p, i) => (i === same ? { ...entry, id: p.id } : p));
    return [...list, entry];
}
/** Put a saved plan on a pre-game game: its plan and attendance. Kids added since default to "here". */
export function applySavedPlan(game, saved, rosterIds) {
    const attendance = {};
    for (const id of rosterIds)
        attendance[id] = saved.attendance[id] ?? game.attendance[id] ?? 'present';
    const missing = rosterIds.some((id) => !(id in saved.attendance));
    return {
        ...game,
        attendance,
        plan: structuredClone(saved.plan),
        needsReplan: missing ? 'A player was added' : undefined,
    };
}
