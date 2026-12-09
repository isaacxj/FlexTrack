import { describe, expect, it } from 'vitest'
import { EXIDX } from './exercises.js'
import { ALL_EQUIPMENT, eqAvailable } from './equipment.js'
import { buildStarterPlan, starterPlanDays, starterPlanOptions, starterRoutines } from './starter.js'

// The approved prescription, written out again rather than imported: a test that reads the
// same table as the code would pass no matter what that table said. [weekday, name, sets].
const APPROVED = {
  ppl: [
    [1, 'Push Day', [['0025', 4, 8], ['0047', 3, 10], ['0426', 3, 10], ['0334', 3, 12], ['0241', 3, 12], ['0251', 3, 10]]],
    [3, 'Pull Day', [['2330', 4, 10], ['0027', 4, 8], ['1323', 3, 10], ['0031', 3, 10], ['0313', 3, 12]]],
    [5, 'Leg Day', [['0043', 4, 8], ['0085', 3, 10], ['0739', 3, 12], ['0585', 3, 12], ['0586', 3, 12], ['0605', 4, 15]]],
  ],
  'upper-lower': [
    [1, 'Upper A', [['0025', 3, 8], ['2330', 3, 10], ['0047', 2, 10], ['1323', 2, 10], ['0334', 2, 12], ['0241', 2, 12], ['0031', 2, 12]]],
    [2, 'Lower A', [['0043', 3, 8], ['0085', 3, 8], ['0739', 2, 10], ['0586', 2, 12], ['0605', 3, 15]]],
    [4, 'Upper B', [['0047', 3, 8], ['0027', 3, 8], ['0426', 2, 10], ['2330', 2, 10], ['0334', 2, 12], ['0241', 2, 12], ['0313', 2, 12]]],
    [5, 'Lower B', [['0739', 3, 10], ['0085', 2, 10], ['0585', 2, 12], ['0586', 3, 12], ['0605', 3, 15]]],
  ],
  'full-body': [
    [1, 'Full Body A', [['0043', 3, 8], ['0025', 3, 8], ['2330', 3, 10], ['0586', 3, 12], ['0334', 2, 12], ['0031', 2, 12]]],
    [3, 'Full Body B', [['0085', 3, 8], ['0047', 3, 10], ['1323', 3, 10], ['0585', 3, 12], ['0334', 2, 12], ['0241', 2, 12]]],
    [5, 'Full Body C', [['0739', 3, 10], ['0025', 2, 10], ['0027', 3, 10], ['0426', 2, 10], ['0586', 3, 12], ['0605', 3, 15]]],
  ],
  '5x5': [
    [1, '5×5 A', [['0043', 5, 5], ['0025', 5, 5], ['0027', 5, 5]]],
    [3, '5×5 B', [['0085', 5, 5], ['0426', 5, 5], ['2330', 5, 5]]],
    [5, '5×5 C', [['0739', 5, 5], ['0047', 5, 5], ['1323', 5, 5]]],
  ],
  'home-dumbbell': [
    [1, 'Home Upper A', [['2982', 3, 10], ['0293', 3, 10], ['0426', 3, 10], ['0334', 3, 12], ['0294', 2, 12], ['2188', 2, 12]]],
    [2, 'Home Lower A', [['1760', 4, 10], ['1459', 3, 10], ['0381', 3, 10], ['3335', 3, 12], ['0409', 3, 12], ['0276', 3, 10]]],
    [4, 'Home Upper B', [['2393', 3, 10], ['0662', 3, 12], ['3972', 3, 10], ['4149', 3, 12], ['0313', 2, 12], ['0333', 2, 12], ['2487', 2, 15]]],
    [5, 'Home Lower B', [['2290', 3, 10], ['0432', 3, 10], ['5121', 3, 12], ['0431', 3, 10], ['4742', 3, 12], ['3449', 3, 16]]],
  ],
  'dumbbell-full-body': [
    [1, 'Dumbbell Full Body A', [['1760', 3, 10], ['2982', 3, 10], ['0293', 3, 10], ['0426', 2, 10], ['1459', 3, 10], ['0294', 2, 12]]],
    [3, 'Dumbbell Full Body B', [['0381', 3, 10], ['0662', 3, 12], ['2393', 3, 10], ['0334', 3, 12], ['3335', 3, 12], ['2188', 2, 12]]],
    [5, 'Dumbbell Full Body C', [['5121', 3, 12], ['3972', 3, 10], ['0432', 3, 10], ['4149', 2, 12], ['0313', 2, 12], ['3449', 3, 16]]],
  ],
  bodyweight: [
    [1, 'Bodyweight A', [['1197', 3, 15], ['0662', 3, 12], ['3381', 3, 10], ['0612', 3, 10], ['2921', 3, 8], ['0276', 3, 10]]],
    [3, 'Bodyweight B', [['0781', 3, 10], ['0283', 3, 8], ['3506', 3, 12], ['2072', 3, 15], ['3387', 3, 10], ['1163', 3, 12]]],
    [5, 'Bodyweight C', [['0514', 3, 10], ['0259', 3, 10], ['3444', 3, 10], ['3436', 3, 12], ['3018', 3, 20], ['6211', 3, 16]]],
  ],
}

const shape = r => r.ex.map(e => [e.id, e.sets, e.reps])

describe('starter plan catalog', () => {
  it('offers exactly the seven plans, with the day count read off the schedule', () => {
    expect(starterPlanOptions()).toEqual([
      { id: 'ppl', days: 3 }, { id: 'upper-lower', days: 4 },
      { id: 'full-body', days: 3 }, { id: '5x5', days: 3 },
      { id: 'home-dumbbell', days: 4 }, { id: 'dumbbell-full-body', days: 3 },
      { id: 'bodyweight', days: 3 },
    ])
    for (const { id, days } of starterPlanOptions()) expect(starterPlanDays(id)).toHaveLength(days)
  })

  it('changes nothing for an unknown plan id', () => {
    expect(buildStarterPlan('nope')).toBeNull()
    expect(buildStarterPlan(undefined)).toBeNull()
    // A click handler wired straight to a loader would hand the event in as the plan.
    expect(buildStarterPlan({ type: 'click' })).toBeNull()
    expect(starterPlanDays('nope')).toBeNull()
  })
})

describe.each(Object.keys(APPROVED))('%s', planId => {
  const approved = APPROVED[planId]

  it('builds the approved exercises, sets and reps in order', () => {
    const { routines } = buildStarterPlan(planId)
    expect(routines.map(r => r.name)).toEqual(approved.map(([, name]) => name))
    routines.forEach((r, i) => expect(shape(r)).toEqual(approved[i][2]))
  })

  it('puts each routine on its approved weekday, by identity not position', () => {
    const { routines, schedule } = buildStarterPlan(planId)
    const nameOf = Object.fromEntries(routines.map(r => [r.id, r.name]))
    expect(schedule.map(({ day, routineId }) => [day, nameOf[routineId]]))
      .toEqual(approved.map(([day, name]) => [day, name]))
  })

  it('references only real exercises and starts every one at weight 0', () => {
    for (const r of buildStarterPlan(planId).routines) {
      for (const e of r.ex) {
        expect(EXIDX[e.id], e.id).toBeTruthy()
        expect(e.sets).toBeGreaterThan(0)
        expect(e.reps).toBeGreaterThan(0)
        expect(e.weight).toBe(0)
      }
    }
  })

  it('mints fresh ids and independent objects on every build', () => {
    const first = buildStarterPlan(planId)
    const second = buildStarterPlan(planId)
    const ids = first.routines.map(r => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(second.routines.some(r => ids.includes(r.id))).toBe(false)
    expect(first.routines[0].ex[0]).not.toBe(second.routines[0].ex[0])
    // and the static definition survives a caller mutating what it got back
    first.routines[0].ex[0].sets = 99
    expect(buildStarterPlan(planId).routines[0].ex[0].sets).toBe(approved[0][2][0][1])
  })
})

describe('starterRoutines (the demo build entry point)', () => {
  it('still returns push, pull and legs unchanged', () => {
    const routines = starterRoutines()
    expect(routines.map(r => r.name)).toEqual(['Push Day', 'Pull Day', 'Leg Day'])
    routines.forEach((r, i) => expect(shape(r)).toEqual(APPROVED.ppl[i][2]))
    expect(routines.map(r => r.emoji)).toEqual(['barbell', 'pullup', 'legs'])
  })

  it('mints fresh ids on every invocation', () => {
    const first = starterRoutines().map(r => r.id)
    const second = starterRoutines().map(r => r.id)
    expect(new Set([...first, ...second]).size).toBe(6)
  })
})

describe('fitting a starter plan to equipment', () => {
  const ids = plan => plan.routines.flatMap(r => r.ex.map(e => e.id))

  it('changes nothing when the equipment already covers the plan', () => {
    const all = ALL_EQUIPMENT
    const fitted = buildStarterPlan('ppl', all)
    expect(fitted.routines.map(shape)).toEqual(APPROVED.ppl.map(([, , list]) => list))
    expect(fitted.fit).toEqual({ swapped: 0, dropped: 0 })
  })

  it('has no fit report when no equipment is given', () => {
    expect(buildStarterPlan('ppl').fit).toBeUndefined()
  })

  it('swaps only what the equipment cannot do, keeping sets and reps', () => {
    const fitted = buildStarterPlan('ppl', ['dumbbell'])
    const push = fitted.routines[0]
    // dumbbell exercises stay put; the barbell bench and the cable pushdown are swapped
    expect(push.ex.map(e => e.id)).toContain('0426')
    expect(push.ex.map(e => e.id)).toContain('0334')
    expect(push.ex[0].id).not.toBe('0025')
    expect(push.ex[0].sets).toBe(4)
    expect(push.ex[0].reps).toBe(8)
    expect(fitted.fit.swapped).toBeGreaterThan(0)
  })

  it('only ever uses exercises the equipment allows (body weight is always allowed)', () => {
    for (const eq of [['dumbbell'], ['barbell', 'dumbbell'], ['band'], []]) {
      for (const { id } of starterPlanOptions()) {
        const fitted = buildStarterPlan(id, eq)
        for (const exId of ids(fitted)) expect(eqAvailable(eq, EXIDX[exId])).toBe(true)
      }
    }
  })

  it('never repeats an exercise inside one routine', () => {
    for (const eq of [['dumbbell'], ['band'], []]) {
      for (const { id } of starterPlanOptions()) {
        for (const r of buildStarterPlan(id, eq).routines) {
          const own = r.ex.map(e => e.id)
          expect(new Set(own).size).toBe(own.length)
        }
      }
    }
  })

  it('never stands in with a stretch, a hold or a drill that needs a ball nobody ticked', () => {
    const bad = /stretch|isometric|squeeze|yoga|toe touch|exercise ball|bosu/i
    for (const eq of [['dumbbell'], ['dumbbell'], ['band'], []]) {
      for (const { id } of starterPlanOptions()) {
        for (const exId of ids(buildStarterPlan(id, eq))) expect(EXIDX[exId].n).not.toMatch(bad)
      }
    }
  })

  it('prefers a loaded exercise over a body-weight drill for a loaded lift', () => {
    // leg extension has no dumbbell twin, so the nearest same-muscle options include plain
    // body-weight drills; a loaded leg exercise still wins
    const legs = buildStarterPlan('ppl', ['dumbbell']).routines.find(r => r.name === 'Leg Day')
    const swappedIn = legs.ex[3]
    expect(swappedIn.id).not.toBe('0585')
    expect(EXIDX[swappedIn.id].eq).toBe('dumbbell')
    expect(EXIDX[swappedIn.id].bp).toBe('upper legs')
  })

  it('swaps a barbell bench press for chest work with the same kit, not a push-up', () => {
    const push = buildStarterPlan('ppl', ['dumbbell']).routines[0]
    expect(EXIDX[push.ex[0].id].eq).toBe('dumbbell')
    expect(EXIDX[push.ex[0].id].bp).toBe('chest')
  })

  it('is deterministic', () => {
    const a = buildStarterPlan('upper-lower', ['dumbbell']).routines.map(shape)
    const b = buildStarterPlan('upper-lower', ['dumbbell']).routines.map(shape)
    expect(a).toEqual(b)
  })

  it('keeps every scheduled day pointing at a routine that exists', () => {
    const fitted = buildStarterPlan('5x5', [])
    const have = new Set(fitted.routines.map(r => r.id))
    for (const { routineId } of fitted.schedule) expect(have.has(routineId)).toBe(true)
  })
})

describe('home plans', () => {
  const kit = (planId, equipment) => buildStarterPlan(planId).routines.flatMap(r => r.ex.map(e => EXIDX[e.id]))
    .filter(ex => !eqAvailable(equipment, ex)).map(ex => ex.n)

  it('the dumbbell plans need nothing but dumbbells: no bench, rack or pull-up bar', () => {
    expect(kit('home-dumbbell', ['dumbbell'])).toEqual([])
    expect(kit('dumbbell-full-body', ['dumbbell'])).toEqual([])
  })

  it('the bodyweight plan needs no equipment at all', () => {
    expect(kit('bodyweight', [])).toEqual([])
  })

  it('has no timed holds or cardio, which a sets-and-reps routine cannot log', () => {
    for (const planId of ['home-dumbbell', 'dumbbell-full-body', 'bodyweight']) {
      for (const r of buildStarterPlan(planId).routines) {
        for (const e of r.ex) {
          expect(EXIDX[e.id].hd, e.id).toBeFalsy()
          expect(EXIDX[e.id].bp, e.id).not.toBe('cardio')
        }
      }
    }
  })

  it('fits a dumbbells-only profile without swapping anything', () => {
    expect(buildStarterPlan('home-dumbbell', ['dumbbell']).fit).toEqual({ swapped: 0, dropped: 0 })
    expect(buildStarterPlan('bodyweight', []).fit).toEqual({ swapped: 0, dropped: 0 })
  })
})
