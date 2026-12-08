// ILLUSTRATIVE 3D GEOMETRY ONLY. Nothing here is authoritative classroom data.
// Authoritative data (building, floor, roomNumber, capacity, status...) always comes from /api/classrooms.
export const LAYOUT = {
  // Exact DB `building` string the provisional model represents. null = first building found in the API data;
  // the user can switch it in the UI. Set this once the real building name is confirmed.
  dbBuilding: null,
  floorBase: 0,                       // UNVERIFIED: is DB floor 0 or 1 the ground floor? Confirm against real data.
  floorLabels: ['Ground', 'Floor 1', 'Floor 2'], // example; extended automatically if DB has more floors
  expectedRooms: 24,                  // owner states: 8 classrooms per floor; the DB remains the source of truth
  floorHeight: 3.2,
  // Provisional U-shaped massing derived from the academic-building photo (not measured).
  wings: [{ w: 16, d: 4, x: 0, z: -5 }, { w: 4, d: 12, x: -6, z: 1 }, { w: 4, d: 12, x: 6, z: 1 }],
  // Illustrative in-floor marker slots [x, z]. Replace with surveyed coordinates.
  slots: [[-6, 5], [-6, 1], [-6, -3], [-2, -5], [2, -5], [6, -3], [6, 1], [6, 5]], // 8 illustrative slots per floor
  // Optional per-room override: { '101': { slot: 3 } }  (floor still comes from the database)
  roomSlots: {},
};

export const floorLabel = (i) => LAYOUT.floorLabels[i] ?? `Floor ${i + LAYOUT.floorBase}`;

export function parseFloorNumber(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^(g|ground|gf|ground\s*floor)$/i.test(s)) return 0;
  const m = /^(?:floor\s*)?(\d+)(?:st|nd|rd|th)?$/i.exec(s);
  return m ? Number(m[1]) : null;
}

// Floor comes from the DB; only the position inside the floor is illustrative.
// Rooms with a missing/non-numeric floor, or more rooms than slots, go to `unplaced` (shown in the list, not in 3D).
export function placeRooms(rooms) {
  const placed = [], unplaced = [], used = {};
  let floors = LAYOUT.floorLabels.length;
  const sorted = [...rooms].sort((a, b) => String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true }));
  for (const r of sorted) {
    const f = parseFloorNumber(r.floor), idx = f === null ? -1 : f - LAYOUT.floorBase;
    if (f === null || !Number.isInteger(f) || idx < 0) { unplaced.push({ room: r, why: 'No usable floor value' }); continue; }
    const taken = (used[idx] ??= new Set());
    let slot = LAYOUT.roomSlots[r.roomNumber]?.slot;
    if (slot === undefined) { slot = 0; while (taken.has(slot)) slot++; }
    if (slot >= LAYOUT.slots.length) { unplaced.push({ room: r, why: 'No free illustrative slot' }); continue; }
    taken.add(slot);
    floors = Math.max(floors, idx + 1);
    placed.push({ room: r, floorIdx: idx, x: LAYOUT.slots[slot][0], z: LAYOUT.slots[slot][1] });
  }
  return { placed, unplaced, floors };
}
