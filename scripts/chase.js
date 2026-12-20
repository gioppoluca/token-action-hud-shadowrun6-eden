import { MODULE } from './constants.js'
import { isVehicle, vehicleLabel as label } from './vehicle-tests.js'
import { Utils } from './utils.js'

const format = (key, values) => game.i18n.format(`tokenActionHud.shadowrun6.vehicle.${key}`, values)
const terrain = [
    { id: 'open', mod: -2, sprint: 0 },
    { id: 'restricted', mod: 0, sprint: 3 },
    { id: 'tight', mod: 1, sprint: 4 }
]
const zones = ['AAA', 'AA', 'A', 'B', 'C', 'D'].map((name, i) => ({ name, pool: 18 - 2 * i, bonus: 6 - i }))

function select(key, options) {
    const choices = options.map((name, index) => new Option(name, index).outerHTML).join('')
    return `<label>${label(key)}<select name="${key}">${choices}</select></label>`
}

function prompt(title, content, ok = 'continue') {
    return foundry.applications.api.DialogV2.prompt({
        window: { title }, content,
        ok: { label: label(ok), callback: (_, button) => Object.fromEntries(new FormData(button.form)) },
        rejectClose: false
    })
}

function pilot(actor) {
    if (!isVehicle(actor)) return actor
    const vehicle = actor.system.vehicle
    if (vehicle && vehicle.opMode !== 'autonomous') return game.actors.get(vehicle.belongs)
}

function bank(driver) {
    return driver?.getFlag?.(MODULE.ID, 'chasePool') ?? { capacity: Number(driver?.system.controlRig) || 0, edge: 0 }
}

function bankFields(driver) {
    const { capacity, edge } = bank(driver)
    return `<label>${label('capacity')}<input type="number" name="capacity" min="0" step="1" value="${Number(capacity)}" required></label>
        <label>${label('stored')}<input type="number" name="edge" min="0" step="1" value="${Number(edge)}" required></label>`
}

function readBank(data) {
    const capacity = Number(data.capacity)
    const edge = Number(data.edge)
    if (![edge, capacity].every(Number.isInteger) || edge < 0 || edge > capacity) {
        ui.notifications.warn(label('invalidPool'))
        return
    }
    return { capacity, edge }
}

async function editBank(actor) {
    const driver = pilot(actor)
    if (!driver?.isOwner) return ui.notifications.warn(label('poolOwner'))
    const data = await prompt(label('chasePool'), bankFields(driver) +
        `<p class="hint">${label('poolHelp')}</p><label><input type="checkbox" name="end"> ${label('endChase')}</label>`, 'save')
    if (!data) return
    if (data.end) await driver.unsetFlag(MODULE.ID, 'chasePool')
    else {
        const value = readBank(data)
        if (!value) return
        await driver.setFlag(MODULE.ID, 'chasePool', value)
    }
    Hooks.callAll('forceUpdateTokenActionHud')
}

export function addChaseTests(actor, tests, add, driverNavigation) {
    const vehicle = isVehicle(actor)
    const driver = pilot(actor)
    const find = id => tests.find(t => t.id === id)
    if (driver?.isOwner && typeof driver.setFlag === 'function') {
        const { edge, capacity } = bank(driver)
        add({ id: 'chasePool', tool: true, group: 'driving', name: `${label('chasePool')} [${edge}/${capacity}]` })
    }
    const sprint = find('sprint')
    if (sprint) {
        for (const id of ['chaseSprint', 'raceFoot']) {
            add({ ...sprint, id, group: 'driving', name: label(id) })
        }
    }
    if (!vehicle) {
        const skills = actor.system.skills ?? {}
        const options = ['outdoors', 'perception', 'influence', 'engineering'].filter(id => skills[id]?.pool > 0)
        if (options.length) add({ id: 'backseat', tool: true, group: 'driving', options, name: label('backseat') })
        if (skills.cracking?.pool > 0 || game.user.isGM) {
            add({ id: 'matrixShadow', group: 'vehicleSensors', tool: true, name: label('matrixShadow') })
        }
    }
    const navigation = find('navigation')
    const route = navigation ?? driverNavigation
    if (route) add({ ...route, group: 'driving', id: 'deadStop', name: label('deadStop'), opposition: 'deadStop' })
    const contact = [find('perception'), find('outdoors.tracking'), navigation].filter(t => t?.pool > 0)
    if (contact.length) add({ id: 'keepContact', group: 'vehicleSensors', name: label('keepContact'), tool: true, contact })
    const stealth = find('stealth')
    if (stealth) add({ ...stealth, group: 'vehicleSensors', id: 'avoidDetection', name: label('avoidDetection'),
        skillId: vehicle ? undefined : stealth.skillId, opposition: 'perception', hint: label('avoidHint') })
    const tracking = find('outdoors.tracking')
    if (tracking) add({ ...tracking, group: 'vehicleSensors', id: 'regainTrail', name: label('regainTrail') + ' [6]', threshold: 6 })
}

async function backseat(actor, test) {
    const targets = Array.from(game.user.targets ?? [])
    const driver = targets.length === 1 && targets[0].actor ? pilot(targets[0].actor) : null
    const visible = driver?.testUserPermission?.(game.user, 'OBSERVER') ? driver : null
    const skills = test.options.map(id => `${Utils.localize('skill.' + id, label(id))} (${actor.system.skills[id].pool})`)
    const data = await prompt(test.name, select('assistance', skills) + bankFields(visible) +
        `<p class="hint">${label('backseatHelp')}</p>`)
    if (!data) return
    const value = readBank(data)
    if (!value) return
    const skillId = test.options[data.assistance]
    const threshold = value.capacity ? 2 + value.edge : 5
    return { ...test, skillId, pool: Number(actor.system.skills[skillId].pool), threshold, bank: value,
        name: `${test.name} [${threshold}]`, hint: label(value.capacity ? 'backseatAward' : 'regularAward') }
}

export function backseatAward(test, hits, threshold) {
    if (!Number.isInteger(hits) || hits < threshold) return
    const { capacity, edge } = test.bank
    if (!capacity) return label('regularAward')
    return format('award', { amount: Math.min(capacity - edge, 1 + Math.floor((hits - threshold) / 2)) })
}

async function keepContact(test) {
    const data = await prompt(test.name, select('method', test.contact.map(t => `${t.name} (${t.pool})`)) +
        select('targetMode', [label('passive'), label('evasive')]) +
        select('matrixSupport', [label('none'), ...zones.map(z => `${z.name} (+${z.bonus})`)]) +
        `<p class="hint">${label('shadowHint')}</p>`)
    if (!data) return
    const method = test.contact[data.method]
    const bonus = zones[Number(data.matrixSupport) - 1]?.bonus ?? 0
    const opposed = data.targetMode === '1'
    return { ...method, id: test.id, skillId: method.vehicle ? undefined : method.skillId,
        name: `${test.name} · ${method.name}${bonus ? ' (+' + bonus + ')' : ''}`,
        pool: method.pool + bonus, opposition: opposed ? 'stealth' : undefined, threshold: opposed ? 0 : 3 }
}

async function matrixShadow(actor, test) {
    const pool = Number(actor.system.skills?.cracking?.pool)
    const sides = pool > 0 ? [label('hacker'), label('security')] : [label('security')]
    const data = await prompt(test.name, select('zone', zones.map(z => `${z.name} · DR ${z.pool} · +${z.bonus}`)) +
        select('side', sides) + `<p class="hint">${label('matrixHint')}</p>`)
    if (!data) return
    const zone = zones[data.zone]
    const security = !(pool > 0) || data.side === '1'
    const name = `${test.name} · ${sides[data.side]} · ${zone.name} (DR ${zone.pool}, +${zone.bonus})`
    return security ? { name, pool: zone.pool, security: true } :
        { name, pool, skillId: 'cracking', attrib: 'log' }
}

export async function prepareChase(actor, test) {
    const action = test.id.split('.')[0]
    if (action === 'chasePool') {
        await editBank(actor)
        return
    }
    if (action === 'backseat') return backseat(actor, test)
    if (action === 'keepContact') return keepContact(test)
    if (action === 'matrixShadow') return matrixShadow(actor, test)
    if (action === 'race' || action === 'raceFoot') return { ...test, hint: [test.hint, label('raceHint')].filter(Boolean).join(' ') }
    if (action === 'ramChase') {
        const range = await prompt(test.name, select('range', ['Close', 'Near']) + `<p>${label('ramChaseHelp')}</p>`)
        return range ? { ...test, name: test.name + (range.range === '0' ? ' · Close' : ' · Near') } : undefined
    }
    if (!['chasePiloting', 'chaseCrash', 'chaseSprint'].includes(action)) return test
    const foot = action === 'chaseSprint'
    const environments = test.ante ? terrain.filter(t => t.id === 'tight') : terrain
    const focus = test.edgeAction === 'focus' ? 1 : 0
    const thresholds = environments.map(t => {
        const mod = test.edgeAction === 'zone' ? Math.min(0, t.mod) : t.mod
        const base = foot ? t.sprint : test.handling + mod
        return Math.max(foot ? 0 : 1, base - focus) + (test.ante ?? 0)
    })
    const data = await prompt(test.name, select('environment', environments.map((t, i) =>
        `${label(t.id)} [${thresholds[i]}]${foot ? '' : ' · ' + label(t.id === 'tight' ? 'acceleration' : 'interval')}`)) +
        `<p class="hint">${label(foot ? 'sprintHint' : 'chaseHint')}</p>`)
    if (!data) return
    const threshold = thresholds[data.environment]
    if (threshold == null) return
    return { ...test, threshold, name: `${test.name} · ${label(environments[data.environment].id)} [${threshold}]` }
}
