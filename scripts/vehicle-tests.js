import { Utils } from './utils.js'

export const vehicleLabel = key => Utils.localize(`tokenActionHud.shadowrun6.vehicle.${key}`)
export const isVehicle = actor => actor?.type?.toLowerCase() === 'vehicle' || actor?.isVehicle === true
export const isVehicleItem = item => item.type === 'gear' && (item.system.isVehicle ||
    /^(VEHICLES?$|DRONE)/.test(item.system.type) ||
    (item.system.vtype && (item.system.handlOn > 0 || item.system.handlOff > 0)))

export function canDriveItem(item) {
    const vehicle = item.system.vehicle
    if (vehicle?.opMode === 'autonomous') return vehicle.handling?.pool > 0
    return ['manual', 'riggedAR', 'riggedVR'].includes(vehicle?.opMode || 'manual')
}

export function linkedVehicle(driver, vehicle) {
    return driver?.id && !isVehicle(driver) && isVehicle(vehicle) && vehicle.isOwner &&
        vehicle.system.vehicle?.belongs === driver.id && hasOperator(vehicle)
}

function itemPool(actor, system) {
    const prepared = system.vehicle?.handling?.pool
    if (prepared != null) return Number(prepared)
    const skill = actor.system.skills?.piloting
    if (!skill) return NaN
    const vr = system.vehicle?.opMode === 'riggedVR'
    const spec = system.vehicle?.spec || system.vtype
    const pool = actor._getSkillPool?.('piloting', spec || undefined, vr ? 'system.attributes.int.pool' : 'system.attributes.rea.pool')
    if (pool != null) return Number(pool) + (vr ? Number(actor.system.controlRig || 0) : 0)
    const { int, rea } = actor.system.attributes ?? {}
    const base = spec && spec === skill.expertise ? skill.poolE : spec && spec === skill.specialization ? skill.poolS : skill.pool
    return Number(base) + (vr ? Number(int?.pool) - Number(rea?.pool) + Number(actor.system.controlRig || 0) : 0)
}

export function hasOperator(actor) {
    const vehicle = actor.system.vehicle
    return vehicle?.opMode === 'autonomous' || (['manual', 'riggedAR', 'riggedVR'].includes(vehicle?.opMode) &&
        Boolean(game.actors.get(vehicle.belongs)))
}

function speedPenalty(system) {
    const { offRoad, speed } = system.vehicle ?? {}
    const interval = offRoad && system.spdiOff > 0 ? system.spdiOff : system.spdiOn
    return interval > 0 && speed > 0 ? Math.floor(speed / interval) : 0
}

function rigRating(actor, item) {
    const vehicle = (item ?? actor).system.vehicle
    if (vehicle?.opMode !== 'riggedVR') return 0
    const driver = item ? actor : game.actors.get(vehicle.belongs)
    return Number(driver.system.controlRig) || 0
}

// Double Clutch p. 140. The operator uses Logic to act and Intuition to respond.
export function sensorTest(actor, id, defending = false) {
    const vehicle = isVehicle(actor)
    const autonomous = vehicle && actor.system.vehicle.opMode === 'autonomous'
    const warfare = id === 'pinpoint'
    const defense = autonomous ? (warfare ? 'autoResist' : 'autoMaintain') : (warfare ? 'resistPinpoint' : 'maintainLock')
    const test = { id, group: 'vehicleSensors', vehicle, opposition: id, name: vehicleLabel(defending ? defense : id) }
    if (autonomous) {
        const skill = warfare ? 'cracking' : 'perception'
        return { ...test, pool: Number(actor.system.skills[skill]?.pool) }
    }

    const driver = vehicle ? game.actors.get(actor.system.vehicle.belongs) : actor
    const skillId = warfare ? 'cracking' : 'electronics'
    const spec = warfare ? 'electronic_warfare' : undefined
    const attrib = defending ? 'int' : 'log'
    const skill = driver?.system.skills?.[skillId]
    if (!skill) return
    const owned = warfare && [skill.specialization, skill.expertise].includes(spec)
    const base = owned ? (skill.expertise === spec ? skill.poolE : skill.poolS) : skill.pool
    const attributes = driver.system.attributes
    const fallback = Number(base) + (defending ? Number(attributes?.int?.pool) - Number(attributes?.log?.pool) : 0)
    const pool = Number(driver._getSkillPool?.(skillId, spec, `system.attributes.${attrib}.pool`) ?? fallback)
    if (vehicle) return { ...test, pool: pool - (driver.getWoundModifier?.() ?? 0) }
    return { ...test, pool, skillId, spec, attrib }
}

function drivingTests(actor, pool, add, item) {
    const system = item ? item.system : actor.system
    const { offRoad } = system.vehicle ?? {}
    const opMode = system.vehicle?.opMode || 'manual'
    const rig = rigRating(actor, item)
    const mode = vehicleLabel(opMode)
    const suffix = item ? ` · ${item.name} (${mode})` : ` · ${mode}`
    const handling = Number(offRoad && system.handlOff > 0 ? system.handlOff : system.handlOn)
    // Controlled tokens already include speed and damage in Eden's prepared pool.
    const speed = speedPenalty(system)
    const controlled = !item && opMode !== 'autonomous'
    if (!controlled) pool -= speed
    const chaseDice = pool + speed
    const driving = { vehicle: true, autonomous: opMode === 'autonomous', group: 'driving', rig, pilotRating: Number(system.pil) }
    const maneuver = { ...driving, pool, suffix, speedPenalty: speed, impact: ramDamage(system) }
    const key = action => item ? `${action}.${item.id}` : action
    for (const action of ['opposedDriving', 'ram']) {
        add({ ...maneuver, id: key(action), opposition: action, name: vehicleLabel(action) + suffix })
    }

    // Chase tests ignore speed only. Keep the rig and any existing wound modifiers.
    add({ ...maneuver, id: key('ramChase'), name: vehicleLabel('ramChase') + suffix, opposition: 'ramChase',
        pool: chaseDice, speedPenalty: 0, impact: system.bod > 0 ? Math.ceil(system.bod / 2) : undefined })
    add({ ...driving, id: key('race'), name: vehicleLabel('race') + suffix, pool: chaseDice })
    const lock = item && opMode === 'autonomous' ? null : sensorTest(actor, 'establishLock')
    if (lock) add({ ...lock, id: key('establishLock'), name: lock.name + suffix })
    const release = { vehicle: true, group: 'vehicleSensors', opposition: 'breakLock' }
    if (!item && opMode === 'autonomous') {
        // DC p. 140 does not specify which autosoft initiates Break.
        for (const skill of ['piloting', 'evasion']) {
            add({ ...release, id: `breakLock.${skill}`, pool: Number(system.skills?.[skill]?.pool),
                name: `${vehicleLabel('breakLock')} · ${vehicleLabel(skill)} (${vehicleLabel('gm')})` })
        }
    } else if (opMode !== 'autonomous') {
        add({ ...release, id: key('breakLock'), pool, name: vehicleLabel('breakLock') + suffix })
    }
    if (handling > 0) {
        const damage = Math.floor((system.physical?.dmg ?? 0) / 3)
        // SR6 p. 201 moves the physical penalty to Handling. Keep other penalties in the pool.
        if (damage && controlled) pool += Math.min(damage, actor.getWoundModifier())
        const modified = handling + damage - rig
        for (const action of ['chasePiloting', 'chaseCrash']) {
            add({ ...driving, id: key(action), name: vehicleLabel(action) + suffix,
                pool: pool + speed, handling: modified, damagePenalty: damage })
        }
        const threshold = Math.max(1, modified)
        for (const action of ['handling', 'crash']) {
            add({ ...driving, id: key(action), pool, threshold, handling: modified, damagePenalty: damage, speedPenalty: speed,
                name: `${vehicleLabel(action)}${suffix} [${threshold}]` })
        }
    }
}

export function addVehicleTests(actor, add) {
    if (isVehicle(actor) && !hasOperator(actor)) return
    if (!isVehicle(actor) || actor.system.vehicle.opMode !== 'autonomous') {
        const pinpoint = sensorTest(actor, 'pinpoint')
        if (pinpoint) add(pinpoint)
    }
    if (!isVehicle(actor)) {
        for (const item of actor.items?.values() ?? []) {
            if (!isVehicleItem(item) || !canDriveItem(item)) continue
            drivingTests(actor, itemPool(actor, item.system), add, item)
        }
        return
    }

    const { skills, vehicle } = actor.system
    const mode = vehicle.opMode
    const pool = Number(skills?.piloting?.pool)
    drivingTests(actor, pool, add)
    // Eden uses the same Vehicle schema for drones and other remote craft.
    if (mode !== 'manual') {
        const threshold = Math.max(1, 3 - rigRating(actor))
        add({ id: 'dock', group: 'driving', vehicle: true, pool, threshold, name: `${vehicleLabel('dock')} [${threshold}]` })
    }
    for (const id of ['piloting', 'evasion', 'perception', 'stealth', 'cracking']) {
        const group = ['piloting', 'evasion'].includes(id) ? 'driving' : 'vehicleSensors'
        const warfare = id === 'cracking' && mode === 'autonomous'
        const name = vehicleLabel(warfare ? 'electronicWarfare' : id)
        add({ id, group, vehicle: true, skillId: warfare ? undefined : id, pool: Number(skills?.[id]?.pool),
            name: id === 'piloting' ? `${name} · ${vehicleLabel(mode)}` : name,
            opposition: id === 'stealth' ? 'perception' : id === 'perception' ? 'stealth' : undefined })
    }
}

function ramDamage(system) {
    if (system.bod > 0) return Math.ceil(system.bod / 2) + speedPenalty(system)
}

export async function rollVehicleTest(actor, test, ref, thresholdRolls) {
    if (test.pool <= 0) return ui.notifications.warn(vehicleLabel('noPool'))
    const { VehicleRoll } = await Utils.importRollTypes()
    const roll = new VehicleRoll()
    roll.title = test.name + (ref ? ` · #${ref}` : '')
    roll.performer = actor.system
    roll.pool = test.pool
    roll.threshold = test.threshold ?? 0
    roll.dialogConfig = { useModifier: true, useThreshold: true, useSustainedSpellModifier: false,
        useWoundModifier: !isVehicle(actor) && !test.autonomous }
    // rollVehicle replaces checkText when skillValue is set. Keep the specific maneuver for custom tests.
    roll.checkText = roll.title
    if (test.skillId) {
        roll.skillId = test.skillId
        roll.skillValue = test.pool
    }
    if (test.threshold || test.hint) thresholdRolls.set(roll, test.hint ?? '')
    return actor.rollVehicle(roll)
}

export async function prepareWeaponRoll(actor, item, bonus = 0) {
    const rollTypes = await Utils.importRollTypes()
    const mounted = isVehicle(actor) && item.system.type?.startsWith('WEAPON_')
    if (mounted && !hasOperator(actor)) {
        ui.notifications.warn(vehicleLabel('missingPilot'))
        return
    }
    if (mounted && !item.system.skill) {
        ui.notifications.warn(vehicleLabel('missingSkill'))
        return
    }
    const roll = new rollTypes.WeaponRoll(actor, item)
    roll.useWildDie = item.system?.wild ? 1 : 0

    if (mounted) {
        roll.pool = await vehicleWeaponPool(actor, roll)
        if (roll.pool == null) return
        roll.dialogConfig = { useWoundModifier: actor.system.vehicle.opMode === 'autonomous',
            useSustainedSpellModifier: false }
    }

    if (bonus) roll.pool = Number(roll.pool) + bonus
    if (mounted && !(roll.pool > 0)) {
        ui.notifications.warn(vehicleLabel('noPool'))
        return
    }
    return roll
}

// Eden uses one generic Targeting rating. Only the operator can identify the software for this weapon.
async function vehicleWeaponPool(actor, roll) {
    if (actor.system.vehicle.opMode !== 'autonomous') return roll.pool

    const software = Array.from(actor.items.values()).filter(item => item.type === 'software' &&
        item.system.type === 'AUTOSOFT' && item.system.subtype === 'TARGETING' && item.system.rating > 0)
    const base = Number(roll.pool) - speedPenalty(actor.system)
    if (!software.length) return base - 1

    const options = software.map((item, index) => new Option(`${item.name} (${item.system.rating})`, index).outerHTML)
    options.push(new Option(vehicleLabel('noTargeting'), -1).outerHTML)
    const index = await foundry.applications.api.DialogV2.prompt({
        window: { title: vehicleLabel('targeting') },
        content: `<select name="targeting">${options.join('')}</select>`,
        ok: { label: vehicleLabel('continue'), callback: (_, button) => Number(button.form.elements.targeting.value) },
        rejectClose: false
    })
    if (index == null || index === false) return
    const rating = Number(software[index]?.system.rating ?? -1)
    return base - actor.getHighestAutosoftRating(actor.items, 'TARGETING') + rating
}
