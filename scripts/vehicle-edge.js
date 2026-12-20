import { isVehicle } from './vehicle-tests.js'

const text = (key, values = {}) => game.i18n.format(`tokenActionHud.shadowrun6.vehicleEdge.${key}`, values)
const warn = key => { ui.notifications.warn(text(key)) }
const kind = test => test.id.split('.')[0]

// Double Clutch pp. 177–179. Costs are advisory, never debited from either Edge pool.
const costs = {
    doubleDown: [2, 4, 6], evasive: 4, aimbot: 6, attackRun: 4, crossfire: 6,
    exit: 6, greaser: 2, zone: 4, pickup: 4, pointDefense: 5, advantage: 1, smoke: [1, 2, 3, 4],
    bootleg: 2, environment: 5, chicken: 6, deadStop: 5, drafting: 2, equalizer: 2, escape: 4,
    evade: [4, 8], focus: 2, brakes: 2, redline: 4, subtle: 3, drift: 2, ante: [2, 4, 6],
    bondo: 2, blackThumb: 2
}
const discounts = {
    combatAce: ['attackRun', 'crossfire'], getaway: ['evade', 'evasive', 'escape'],
    interceptor: ['redline', 'focus', 'zone'], reckless: ['chicken', 'equalizer', 'ante'],
    stunt: ['bootleg', 'drift', 'pickup', 'exit']
}

const chaseDrive = ['bootleg', 'drafting', 'brakes', 'redline', 'evade', 'drift']
const chaseBoth = ['escape', 'environment', 'equalizer']

function select(key, options) {
    return `<div class="form-group"><label>${text(key)}</label><select name="${key}">${options.map(
        ([value, name]) => new Option(name, value).outerHTML).join('')}</select></div>`
}
const choices = (key, ids) => select(key, ids.map(id => [id, text(id)]))
const number = (key, value = 0, min = 0, max = '') => `<div class="form-group"><label>${text(key)}</label>
    <input type="number" required name="${key}" value="${Number(value)}" step="1" min="${min}" max="${max}"></div>`
const check = key => `<label class="flexrow"><input type="checkbox" name="${key}"> ${text(key)}</label>`

function ask(title, content) {
    return foundry.applications.api.DialogV2.prompt({
        window: { title }, content, rejectClose: false,
        ok: { label: text('continue'), callback: (_, button) => {
            if (button.form.reportValidity?.() === false) return
            return Object.fromEntries(new FormData(button.form))
        } }
    })
}

function costLabel(id) {
    return text(id) + (costs[id] ? ` · ${[costs[id]].flat().join('/')} Edge` : '')
}

function costFields(id, driving) {
    if (!costs[id]) return ''
    let html = Array.isArray(costs[id]) ? select('cost', costs[id].map(c => [c, c + ' Edge'])) : ''
    const style = Object.keys(discounts).find(k => discounts[k].includes(id))
    if (style) html += check(style)
    if (id === 'doubleDown') html += check('wildDiscount')
    if (driving && ['zone', 'pickup', 'exit', 'bootleg', 'chicken', 'drafting', 'evade', 'brakes', 'redline', 'drift',
        'environment', 'equalizer', 'escape', 'focus', 'ante', 'advantage', 'doubleDown'].includes(id)) {
        html += number('determination')
    }
    return html + `<p class="hint">${text('manual')}</p>`
}

function edgeCost(id, data) {
    let cost = Number(data.cost ?? costs[id])
    if (data.wildDiscount || Object.entries(discounts).some(([style, ids]) => data[style] && ids.includes(id))) cost /= 2
    return Math.max(1, cost - Number(data.determination || 0))
}

function rangedWeapons(actor) {
    return Array.from(actor.items.values()).filter(item => item.type === 'gear' && item.system.skill &&
        /^WEAPON_(FIREARMS|RANGED|SPECIAL)$/.test(item.system.type) &&
        !(item.system.ammocap > 0 && item.system.ammocount <= 0))
}

function candidates(id, tests) {
    const types = {
        handling: ['handling', 'crash', 'opposedDriving', 'ram', 'ramChase', 'chasePiloting', 'chaseCrash', 'race'],
        zone: ['handling', 'crash', 'chasePiloting', 'chaseCrash'],
        exit: ['handling'], pickup: ['handling'], focus: ['chasePiloting', 'chaseSprint'],
        ante: ['chasePiloting', 'chaseSprint'], attackRun: ['ram', 'ramChase'],
        subtle: ['stealth', 'avoidDetection'], deadStop: ['deadStop']
    }
    if (chaseDrive.includes(id)) types[id] = ['chasePiloting']
    if (chaseBoth.includes(id)) types[id] = ['chasePiloting', 'chaseSprint']
    return tests.filter(t => types[id]?.includes(kind(t)) && (id === 'handling' || !t.autonomous) &&
        (id !== 'subtle' || t.vehicle) && t.pool > 0)
}

function fields(id, tests, guns, actor, driver) {
    const actions = tests.map(t => [t.id, t.name + ' (' + t.pool + ')'])
    if (chaseDrive.includes(id) || chaseBoth.includes(id)) actions.unshift(['done', text('done')])
    for (const gun of guns) actions.push(['gun.' + gun.id, gun.name])
    let html = actions.length ? select('test', actions) : ''
    if (id === 'handling') html += choices('upgrade', ['none', 'improved1', 'improved2', 'wire1', 'wire2']) + number('stability', 0, 0, 3)
    if (id === 'aimbot') html += number('net') + number('sensor', actor.system.sen || 0)
    if (id === 'advantage') html += number('hits') + number('rig', driver?.system.controlRig || 0, 1)
    if (id === 'chicken') html += choices('terrain', ['restricted', 'tight']) + number('ownNet') + number('otherNet')
    if (id === 'doubleDown') html += number('fives') + check('existingOne')
    if (id === 'evasive' || id === 'crossfire') html += number('incoming')
    if (id === 'link') {
        html += check('primaryBlast')
        for (const [i, gun] of guns.entries()) {
            html += `<div class="form-group"><label>${String(gun.name).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)}</label>
                <select name="extra${i}">${['skip', 'normal', 'blast'].map(v => new Option(text(v), v).outerHTML).join('')}</select></div>`
        }
    }
    if (id === 'folded' || id === 'realistic') html += number('rating', 1, 1, 4)
    if (id === 'compartment') html += number('cf', 1, 1, 4) + number('methods')
    if (id === 'arm') html += number('skillDice') + number('control', driver?.system.attributes?.log?.pool || 1, 1)
    if (id === 'guide') html += number('processing', 1, 1) + number('host', 1, 1)
    return html
}

async function wildDice(actor, data, name) {
    const roll = await new Roll(`${Number(data.cost) / 2}d6`).evaluate()
    const dice = roll.dice[0].results.map(die => die.result)
    const cancel = data.existingOne || dice.includes(1)
    const hits = 3 * dice.filter(n => n === 6 || (n === 5 && !cancel)).length
    const lost = cancel ? Number(data.fives) : 0
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }),
        flavor: name + ' · ' + text('wildResult', { hits, lost }) }, { rollMode: game.settings.get('core', 'rollMode') })
}

// Keep the real item for ammo updates. Eden reads both computed values again on fire mode changes.
export function linkedWeapon(item, ar, dv) {
    return new Proxy(item, {
        get(target, key) {
            if (key === 'calculatedAttackRating') return (target.calculatedAttackRating ?? target.system.attackRating).map(
                value => value > 0 ? Number(value) + ar : value)
            if (key === 'calculatedDamage') return Number(target.calculatedDamage ?? target.system.dmg) + dv
            const value = target[key]
            return typeof value === 'function' && key !== 'constructor' ? value.bind(target) : value
        }
    })
}

function linkBonus(guns, primary, data) {
    if (game.user.targets.size !== 1) return warn('oneTarget')
    let ar = 0
    let dv = 0
    for (const [i, gun] of guns.entries()) {
        const mode = data['extra' + i]
        if (!mode || mode === 'skip') continue
        if (gun === primary || (data.primaryBlast && mode !== 'blast')) return warn('badLink')
        ar++
        dv += Number(gun.calculatedDamage ?? gun.system.dmg) >= 5 ? 2 : 1
    }
    if (!ar) return warn('badLink')
    return { ar, dv }
}

function adjustHandling(test, id, data) {
    const wire = data.upgrade?.startsWith('wire')
    const rating = Number(data.upgrade?.slice(-1)) || 0
    if (wire && (test.autonomous || test.rig > 0 || !(test.pilotRating >= 2 * rating))) return warn('wireLimit')
    if (wire) test.pool += 2
    if (wire && rating === 2) test.hint += ' ' + text('wireEdge')
    if (test.speedPenalty) test.pool += Math.min(test.speedPenalty, Number(data.stability || 0))
    if (test.handling != null) {
        test.handling -= id === 'zone' ? test.damagePenalty : rating
        if (test.threshold != null) {
            test.threshold = Math.max(1, test.handling)
            test.name = test.name.replace(/\[\d+\]$/, '[' + test.threshold + ']')
        }
    }
    return test
}

export async function prepareEdge(actor, tests) {
    const vehicle = isVehicle(actor)
    const auto = vehicle && actor.system.vehicle.opMode === 'autonomous'
    const driver = vehicle ? (auto ? null : game.actors.get(actor.system.vehicle.belongs)) : actor
    const skill = driver?.system.skills?.piloting
    const ranks = Number(skill?.rank ?? skill?.points ?? 0)
    const guns = rangedWeapons(actor)
    const handling = candidates('handling', tests)
    const driving = handling.some(t => !t.autonomous)
    const choicesByAction = auto ? [] : ['doubleDown']
    if (driving) choicesByAction.push('smoke', 'greaser', 'chicken')
    if (vehicle && !auto) choicesByAction.push('evasive', 'crossfire', 'aimbot')
    if (driving && driver?.system.controlRig > 0) choicesByAction.push('advantage')
    if (guns.length && !auto) choicesByAction.push('pointDefense')
    if (vehicle && guns.length > 1) choicesByAction.push('link')
    if (handling.length) choicesByAction.push('handling')
    if (!auto) {
        for (const id of [...chaseDrive, ...chaseBoth, 'zone', 'exit', 'pickup', 'focus', 'ante', 'subtle', 'deadStop', 'attackRun']) {
            if (candidates(id, tests).length || (id === 'attackRun' && vehicle && guns.length)) choicesByAction.push(id)
        }
    }
    if (tests.some(t => t.id === 'perception' && t.pool > 0)) choicesByAction.push('folded', 'compartment', 'realistic', 'panel', 'popout')
    if (!vehicle && actor.system.skills?.engineering) choicesByAction.push('bondo', 'blackThumb')
    choicesByAction.push('arm', 'guide')
    const options = choicesByAction.map(key => [key, costLabel(key)])
        .sort((a, b) => a[1].localeCompare(b[1], game.i18n.lang))
    const choice = await ask(text('title'), select('action', options))
    if (!choice || !choicesByAction.includes(choice.action)) return
    const id = choice.action
    const available = candidates(id, tests)
    const weapons = id === 'pointDefense' || (vehicle && ['attackRun', 'link'].includes(id)) ? guns : []
    const hint = text(id + 'Help')
    const data = await ask(costLabel(id), `<p>${hint}</p>` + fields(id, available, weapons, actor, driver) + costFields(id, driving))
    if (!data) return
    if (data.test === 'chaseSprint' || !driving) delete data.determination
    const name = text(id) + (costs[id] ? ' · ' + edgeCost(id, data) + ' Edge' : '')
    if (id === 'doubleDown') {
        await wildDice(actor, data, name)
        return
    }
    if (id === 'aimbot' || id === 'advantage') {
        const hits = id === 'aimbot' ? (Number(data.net) > 0 ? Number(data.net) + Number(data.sensor) : 0)
            : Number(data.hits) + Number(data.rig)
        ui.notifications.info(name + ' · ' + text(id === 'aimbot' ? 'finalNet' : 'finalHits', { hits }))
        return
    }
    if (id === 'chicken') {
        if (!['restricted', 'tight'].includes(data.terrain)) return
        const diff = Number(data.ownNet) - Number(data.otherNet)
        ui.notifications.info(name + ' · ' + text(diff === 0 ? 'tie' : diff < 0 ? 'ownCrash' : 'otherCrash'))
        return
    }
    if (id === 'bondo' || id === 'blackThumb') return { id: 'workshop', job: id === 'bondo' ? 'juryRig' : 'repair', name, hint }
    if (id === 'evasive' || id === 'crossfire') {
        return { name, hint, edgeDefense: true, threshold: Number(data.incoming),
            pool: Number(actor.system.defensepool?.physical?.pool) + (id === 'evasive' ? ranks : 0) }
    }
    if (id === 'arm' || id === 'guide') {
        const pool = id === 'arm' ? Number(data.skillDice) + Math.ceil(Number(data.control) / 2) : Number(data.processing) + Number(data.host)
        return { name, pool, hint, fixedPool: id === 'guide' }
    }
    if (['folded', 'compartment', 'realistic', 'panel', 'popout'].includes(id)) {
        const source = tests.find(t => t.id === (id === 'folded' && !vehicle ? 'perception.visual' : 'perception'))
        if (!(source?.pool > 0)) return
        const threshold = { folded: Number(data.rating) + 1, compartment: Math.max(1, 8 - data.cf - data.methods),
            realistic: Number(data.rating), panel: 2, popout: 4 }[id]
        return { ...source, name: name + ' [' + threshold + ']', hint, skillId: vehicle ? undefined : source.skillId,
            threshold, opposition: undefined }
    }
    const weapon = weapons.find(item => data.test === 'gun.' + item.id)
    if (weapon) {
        const link = id === 'link' ? linkBonus(weapons, weapon, data) : undefined
        if (id === 'link' && !link) return
        return { name, hint, edgeWeapon: weapon, link, bonus: id === 'attackRun' ? ranks : 0,
            threshold: id === 'pointDefense' ? 5 : 0 }
    }
    const source = available.find(t => t.id === data.test)
    if (!source) {
        if (available.length && data.test !== 'done') return
        ui.notifications.info(name + ' · ' + hint)
        return
    }
    const test = { ...source, name: id === 'deadStop' ? name : name + ' · ' + source.name, hint, edgeAction: id }
    if (id === 'handling' || id === 'zone') return adjustHandling(test, id, data)
    if (id === 'attackRun' || id === 'subtle') {
        test.pool += ranks
        test.skillId = undefined
    }
    if (id === 'ante') test.ante = Number(data.cost) / 2
    return test
}
