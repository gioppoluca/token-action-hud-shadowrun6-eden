import { isVehicle, isVehicleItem, linkedVehicle } from './vehicle-tests.js'

const text = (key, values = {}) => game.i18n.format(`tokenActionHud.shadowrun6.workshop.${key}`, values)
const engineering = ['diagnose', 'repair', 'juryRig', 'install', 'tires', 'disassemble', 'adapt', 'design', 'build',
    'scavenge', 'stripParts', 'steal']
const mechanics = ['automotive_mechanic', 'aeronautics_mechanic', 'nautical_mechanic', 'industrial_mechanic']
const rushJobs = ['diagnose', 'repair', 'install', 'tires', 'disassemble', 'adapt', 'build', 'stripParts']

function select(key, options) {
    return `<div class="form-group"><label>${text(key)}</label><select name="${key}">${options.map(
        ([value, name]) => new Option(name, value).outerHTML).join('')}</select></div>`
}

function choices(key, ids) {
    return select(key, ids.map(id => [id, text(id)]))
}

function number(key, value, min = 0, max = null, step = 1) {
    return `<div class="form-group"><label>${text(key)}</label><input type="number" name="${key}"
        value="${value == null ? '' : Number(value)}" min="${min}" ${max == null ? '' : 'max="' + max + '"'} step="${step}" required></div>`
}

function check(key, checked = false) {
    return `<label class="flexrow"><input type="checkbox" name="${key}" ${checked ? 'checked' : ''}> ${text(key)}</label>`
}

function ask(title, content) {
    return foundry.applications.api.DialogV2.prompt({
        window: { title: text(title) }, content,
        ok: { label: text('continue'), callback: (_, button) => {
            if (button.form.reportValidity?.() === false) return
            return Object.fromEntries(new FormData(button.form))
        } },
        rejectClose: false
    })
}

// A target supplies defaults only. All tests are rolled by the selected character.
function vehicles(actor) {
    const options = new Map()
    for (const token of game.user.targets ?? []) {
        if (isVehicle(token.actor) && token.actor.testUserPermission(game.user, 'OBSERVER')) {
            options.set(token.actor.uuid, { name: token.name, system: token.actor.system })
        }
    }
    options.set('manual', { name: text('manual'), system: {} })
    for (const item of actor.items.values()) {
        if (isVehicleItem(item)) options.set('item.' + item.id, item)
    }
    for (const vehicle of game.actors.values()) {
        if (linkedVehicle(actor, vehicle) && !options.has(vehicle.uuid)) options.set(vehicle.uuid, vehicle)
    }
    return options
}

function fields(job, system) {
    const damage = Number(system.physical?.dmg) || 0
    const monitor = Number(system.physical?.max) || (system.bod > 0 ? 8 + Math.ceil(system.bod / 2) : null)
    const destroyed = monitor && damage >= monitor
    switch (job) {
        case 'diagnose':
            return number('damage', damage || null, 3) + check('allFaults', true) + check('destroyed', destroyed)
        case 'damageTable':
            return number('count', Math.max(1, Math.floor(damage / 3)), 1, 100)
        case 'repair':
            return number('damage', damage || null, 1) + choices('category', ['consumer', 'industrial', 'military']) +
                check('specialized') + check('used') + check('total', destroyed) + number('assistNano', 0, 0, 4)
        case 'juryRig': return number('threshold', null, 1)
        case 'install': return number('slots', 1, 0, null, 0.5)
        case 'tires': return choices('tools', ['shop', 'kit'])
        case 'disassemble': return number('body', system.bod, 1) + choices('attribute', ['log', 'int', 'agi'])
        case 'design': return number('points', null, 1) + choices('period', ['day', 'week', 'month'])
        case 'scavenge': return choices('attribute', ['int', 'log']) + number('monitor', monitor, 1)
        case 'wreck': return number('monitor', monitor, 1)
        case 'steal': return number('pilot', system.pil) + number('antiTheft', 1, 0, 4) + check('driverSeat')
        case 'nano': return number('rating', 1, 1, 4)
        case 'crew': return number('body', system.bod, 1) + number('members', 2, 1)
        case 'fatigue': return number('checkNumber', 1, 1) + number('crewSize', 0)
        default: return ''
    }
}

// Use smaller units for half slots and rushed work. Eden accepts whole intervals only.
function extended(threshold, interval, intervalScale, rush = 0) {
    interval /= 2 ** rush
    const smaller = { week: [7, 'day'], day: [24, 'hour'], hour: [60, 'minute'], minute: [60, 'second'] }
    while (!Number.isInteger(interval) && smaller[intervalScale]) {
        const [factor, unit] = smaller[intervalScale]
        interval *= factor
        intervalScale = unit
    }
    if (!Number.isSafeInteger(interval) || interval < 1) return
    return { threshold: threshold + 2 * rush, interval, intervalScale }
}

function parameters(job, data) {
    const rush = Number(data.rush || 0)
    const damage = Number(data.damage)
    switch (job) {
        case 'diagnose': {
            const count = data.allFaults ? Math.floor(damage / 3) : 1
            const test = extended(2 + count + (data.destroyed ? 2 : 0), 60, 'minute', rush)
            return test && { ...test, hint: text('diagnosisHint', { count }) }
        }
        case 'repair': {
            const base = { consumer: 7, industrial: 9, military: 11 }[data.category]
            const hours = data.total ? 10 : damage <= 3 ? 1 : damage <= 6 ? 2 : 4
            return extended(base + (data.specialized ? 1 : 0) + (data.used ? 2 : 0), hours, 'hour', rush)
        }
        case 'install': {
            const slots = Number(data.slots) || 1
            return extended(slots * 8, slots, 'hour', rush)
        }
        case 'tires': return extended(2, data.tools === 'kit' ? 20 : 10, 'minute', rush)
        case 'disassemble': return extended(Number(data.body), 1, 'minute', rush)
        case 'adapt': return extended(4, 1, 'hour', rush)
        case 'design': return extended(Math.ceil(data.points / { day: 5, week: 10, month: 20 }[data.period]), 1, data.period)
        case 'build': return extended(20, 1, 'week', rush)
        case 'stripParts': return extended(8, 10, 'minute', rush)
        case 'steal': return extended(3 * (Number(data.pilot) + Number(data.antiTheft)), 10, 'second')
        case 'ownership': return extended(24, 1, 'hour')
        case 'juryRig': return { threshold: Number(data.threshold) }
        case 'scavenge': return { hint: text('partsHint', { dice: Number(data.monitor) }) }
        case 'wreck': return { pool: Number(data.monitor), fixedPool: true }
        case 'nano': return { pool: Number(data.rating), fixedPool: true }
        case 'crew': return { pool: 5 + Number(data.members), fixedPool: true }
        case 'fatigue': {
            const threshold = 1 + Number(data.checkNumber)
            return Number(data.crewSize) ? { threshold, pool: 5 + Number(data.crewSize), fixedPool: true }
                : { threshold, primary: 'bod', secondary: 'wil' }
        }
    }
}

async function damageTable(actor, count) {
    const roll = await new Roll(`${count}d6`).evaluate()
    const categories = ['chassis', 'chassis', 'powertrain', 'electrical', 'armor', 'armor']
    const results = roll.dice[0].results.map(die => `${die.result} · ${text(categories[die.result - 1])}`)
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: [text('damageTable'), ...results].join('<br>') },
        { rollMode: game.settings.get('core', 'rollMode') })
}

export async function prepareWorkshop(actor, edge) {
    const equipment = vehicles(actor)
    const skills = actor.system.skills ?? {}
    const jobs = [...(skills.engineering ? engineering : []), ...(skills.electronics ? ['ownership'] : []),
        'damageTable', 'wreck', 'nano', 'crew', 'fatigue']
    const choice = await ask('title', choices('job', edge?.job ? [edge.job] : jobs) +
        select('vehicle', Array.from(equipment, ([id, doc]) => [id, doc.name])))
    if (!choice) return
    const job = edge?.job ?? choice.job
    const subject = equipment.get(choice.vehicle)
    if (!subject || !jobs.includes(job)) return
    const system = subject.system
    if (job === 'steal' && (system.isDrone || /^DRONE/.test(system.type) || Number(system.sea) === 0)) {
        ui.notifications.warn(text('noDriver'))
        return
    }
    const skillId = engineering.includes(job) ? 'engineering' : job === 'ownership' ? 'electronics' : undefined
    const skill = skills[skillId]
    let content = fields(job, system)
    if (skillId === 'engineering' && job !== 'adapt') {
        const specs = mechanics.filter(spec => [skill.specialization, skill.expertise].includes(spec) ||
            skill.expandedSpecializations?.some(extra => (extra?.id ?? extra?.name ?? extra) === spec))
        if (specs.length) content += choices('spec', ['general', ...specs])
    }
    if (rushJobs.includes(job)) {
        content += number('team', 0) + number('rush', edge?.job ? 1 : 0, edge?.job ? 1 : 0) + `<p class="hint">${text('rushHint')}</p>`
    }
    const hints = ['repair', 'juryRig', 'install', 'disassemble', 'build', 'steal', 'ownership', 'nano', 'crew', 'fatigue']
    const hint = edge?.job ? edge.hint : hints.includes(job) ? text(job + 'Hint') : ''
    if (hint) content += `<p class="hint">${hint}</p>`
    const data = content ? await ask(job, content) : {}
    if (!data) return
    if (job === 'damageTable') {
        await damageTable(actor, Number(data.count))
        return
    }
    if (job === 'steal' && !data.driverSeat) {
        ui.notifications.warn(text('noDriver'))
        return
    }
    if (job === 'crew' && Number(data.members) > Math.ceil(data.body / 2)) {
        ui.notifications.warn(text('tooMany'))
        return
    }
    const params = parameters(job, data)
    if (!params || (params.threshold !== undefined && (!Number.isSafeInteger(params.threshold) || params.threshold < 1))) {
        ui.notifications.warn(text('invalid'))
        return
    }
    const spec = job === 'adapt' ? 'armorer' : job === 'ownership' ? 'hardware' : data.spec === 'general' ? undefined : data.spec
    const attrib = data.attribute ?? (job === 'juryRig' ? 'int' : 'log')
    const time = params.interval ? ` · ${params.interval} ${text(params.intervalScale)}` : ''
    const name = (edge?.job ? edge.name : text(job)) + (params.threshold ? ` [${params.threshold}${time}]` : '')
    return { name, hint, skillId, spec, attrib, bonus: Number(data.team || 0) + Number(data.assistNano || 0), ...params }
}
