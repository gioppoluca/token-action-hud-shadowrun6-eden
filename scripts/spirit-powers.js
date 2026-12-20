import { MODULE } from './constants.js'
import { attribute, specializationPool } from './utility-tests.js'
import { astralWays, optional, standard } from './spirit-profiles.js'
import { isVehicle } from './vehicle-tests.js'

const text = (id, values = {}) => game.i18n.format(`tokenActionHud.shadowrun6.spirit.${id}`, values)
const warn = id => { ui.notifications.warn(text(id)) }
const spirit = actor => actor?.type?.toLowerCase() === 'spirit'
const normalize = name => String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const base = key => key.split('.')[0]
const sustained = new Set('animalcontrol compulsion concealment confusion engulf guard materialization mistform movement petrification psychokinesis weathercontrol'.split(' '))
const passive = new Set('armor astralform energyaura enhancedsenses hardenedarmor hardenedmysticarmor mysticarmor sapience venom wildspirit'.split(' '))

// SR6 pp. 221–228. Each opposition key is rebuilt locally by the defender.
const rolls = {
    accident: ['mag', 'wil'], binding: ['mag', 'agi'],
    compulsion: ['mag', 'cha'], influence: ['mag', 'cha'],
    fear: ['wil', 'mag'], movement: ['mag', 'wil'],
    elementalattack: ['mag', 'agi'], noxiousbreath: ['agi', 'mag'],
    corrosivespit: ['mag', 'agi'], petrification: ['mag', 'int'],
    psychokinesis: ['mag', 'wil'], search: ['mag', 'int'], weathercontrol: ['mag', 'wil']
}
const defenses = {
    accident: ['rea', 'cha'], mental: ['wil', 'log'], petrification: ['rea', 'wil'],
    astral: ['int', 'log'], physical: ['rea', 'int']
}
const known = new Set([...Object.keys(rolls), ...sustained, ...passive, 'naturalweapon', 'innatespell', 'silence',
    'shadowcloak', 'quake', 'realisticform'])
const aliases = { conceal: 'concealment', incidente: 'accident', paura: 'fear', influenza: 'influence',
    confusione: 'confusion', occultamento: 'concealment', materializzazione: 'materialization',
    ricerca: 'search', movimento: 'movement', attaccoelementale: 'elementalattack', psicocinesi: 'psychokinesis',
    formaastrale: 'astralform', pietrificazione: 'petrification', incantesimoinnato: 'innatespell',
    armanaturale: 'naturalweapon', controlloatmosferico: 'weathercontrol' }

function importedPower(item) {
    const origin = item.flags?.['shadowrun-items-importer']?.importedFromWorldItem
    return ['powers', 'optional_powers'].includes(origin?.section) ? origin : null
}

function identify(item) {
    const origin = importedPower(item)
    for (const name of [item.system.genesisID, item.name, origin?.raw, origin?.candidate, origin?.name]) {
        if (!name) continue
        const id = normalize(String(name).split(/[(:\[]|\s+[-–] /)[0])
        if (known.has(id)) return id
        if (Object.hasOwn(aliases, id)) return aliases[id]
        if (game.i18n.lang === 'it') {
            for (const key of known) if (normalize(label(key)) === id) return key
        }
    }
}

function label(key) {
    const [id, variant] = key.split('.')
    return text('names.' + id) + (variant ? ' (' + (/^\d+$/.test(variant) ? variant : text('variants.' + variant)) + ')' : '')
}

function profile(actor, hasItems) {
    const type = actor.system.spiritType
    const force = Number(actor.system.rating)
    const saved = actor.getFlag(MODULE.ID, 'spiritProfile') ?? 'auto'
    const named = astralWays.filter(([, family]) => family === type)
    const match = named.find(([name, , f]) => saved === 'auto' ? !hasItems && normalize(actor.name) === normalize(name) && f === force : name === saved)
    if (match) return { id: match[0], powers: match[3].split(' '), saved, named }
    if (saved === 'sheet' || (saved === 'auto' && hasItems) || !Object.hasOwn(standard, type)) {
        return { id: 'sheet', powers: [], saved, named }
    }
    const choices = optional[type].split(' ')
    const limit = Math.floor(force / 3)
    const selected = actor.getFlag(MODULE.ID, 'spiritOptions') ?? []
    const extra = choices.filter(key => selected.includes(key)).slice(0, limit)
    return { id: 'standard', powers: [...standard[type].split(' '), ...extra], saved, named, choices, limit, extra }
}

function powerList(actor) {
    // The import section determines visibility even when no roll is mapped.
    const items = Array.from(actor.items.values()).filter(item =>
        item.type === 'critterpower' || (item.type === 'spell' && importedPower(item)))
    const preset = profile(actor, items.length)
    const active = actor.getFlag(MODULE.ID, 'spiritSustained') ?? []
    const powers = items.map(item => {
        const key = identify(item)
        return { id: 'item.' + item.id, key, name: item.name, item, on: !!item.system.isSustained,
            sustain: item.system.duration ? item.system.duration === 'sustained' : sustained.has(key) }
    })
    // Summoned dinosaurs manifest physically as dual-natured critters (Astral Ways p. 141).
    for (const id of preset.powers) {
        if (id === 'materialization' && preset.powers.includes('wildspirit')) continue
        const key = base(id)
        if (powers.some(p => p.item && p.key === key && (!id.includes('.') || normalize(p.name) === normalize(label(id)) ||
            normalize(p.name) === key || preset.powers.filter(v => base(v) === key).length === 1))) continue
        powers.push({ id, key, name: label(id), sustain: sustained.has(key), on: active.includes(id) })
    }
    powers.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
    return { powers, preset }
}

function skill(actor, id, spec) {
    const value = actor.system.skills?.[id]
    if (!value) return 0
    const owned = spec && ([value.specialization, value.expertise].includes(spec) ||
        value.expandedSpecializations?.some(s => (s.id ?? s.name ?? s) === spec))
    return specializationPool(actor, id, value, spec, owned)
}

function pair(actor, primary, secondary) {
    return { primary, secondary, pool: attribute(actor, primary) + attribute(actor, secondary) }
}

function powerTest(actor, key) {
    const data = rolls[key]
    if (data) return pair(actor, ...data)
    if (key === 'engulf' || key === 'naturalweapon') return { pool: skill(actor, 'close_combat') }
    if (key === 'innatespell') {
        const sorcery = actor.system.skills?.sorcery
        return { pool: (sorcery?.rank ?? sorcery?.points) > 0 ? skill(actor, 'sorcery', 'spellcasting') : attribute(actor, 'mag') }
    }
    if (key === 'astral') {
        if (!(actor.system.skills?.astral?.pool > 0)) return { pool: 0 }
        const pool = skill(actor, 'astral', 'astral_combat') - attribute(actor, 'int') + attribute(actor, 'wil')
        return { pool }
    }
    if (key === 'summoning' || key === 'banishing') return { pool: skill(actor, 'conjuring', key) }
    if (key === 'force') return { pool: 2 * Number(actor.system.rating), fixedPool: true }
    if (key === 'drain') return pair(actor, 'wil', attribute(actor, 'int') >= attribute(actor, 'cha') ? 'int' : 'cha')
}

// A shortcut is local to this client. An unlinked scene token keeps its own synthetic actor.
const selected = new Map()
function ownedSpirit(uuid) {
    const doc = uuid && fromUuidSync(uuid)
    const actor = doc?.actor ?? doc
    if (spirit(actor) && actor.isOwner && (!doc.actor || doc.parent?.id === game.scenes.current?.id)) {
        return { actor, token: doc.actor ? doc : null }
    }
}

function conjurer(actor) {
    const s = actor.system.skills?.conjuring
    return !spirit(actor) && !isVehicle(actor) && s?.pool > 0 && (s.rank ?? s.points ?? s.pool) > 0
}

export function spiritActions(actor) {
    const actions = []
    let prefix = ''
    const add = (id, name, key) => {
        const pool = powerTest(actor, key)?.pool
        actions.push({ id: prefix + id, name: name + (pool > 0 ? ' (' + pool + ')' : '') })
    }
    if (conjurer(actor)) {
        for (const id of ['summoning', 'banishing']) add(id, text(id), id)
        const uuid = selected.get(actor.uuid)
        const current = ownedSpirit(uuid)
        add('select', text('select') + (current ? ' · ' + (current.token ?? current.actor).name : ''))
        if (!current) return actions
        actor = current.actor
        prefix = uuid + '~'
    }
    if (!spirit(actor)) return actions
    const { powers, preset } = powerList(actor)
    const title = preset.id === 'standard' ? text('families.' + actor.system.spiritType)
        : preset.id === 'sheet' ? text('sheet') : preset.id
    add('profile', text('profile') + ' · ' + title + ' · F' + actor.system.rating)
    if (preset.limit) add('options', text('options') + ' ' + preset.extra.length + '/' + preset.limit)
    if (powers.some(p => p.sustain)) add('sustain', text('sustain') + ' ' + powers.filter(p => p.sustain && p.on).length + '/' + attribute(actor, 'mag'))
    add('force', text('force'), 'force')
    if (actor.system.skills?.astral?.pool > 0) add('astral', text('astral'), 'astral')
    if (powers.some(p => p.key === 'innatespell')) add('drain', text('drain'), 'drain')
    for (const p of powers) {
        const action = p.item?.system.action
        const kind = action === 'minor_action' ? 'minor' : action === 'major_action' ? 'major'
            : ['auto', 'passive'].includes(action) ? 'passive' : p.key === 'psychokinesis' ? 'minor'
            : passive.has(p.key) ? 'passive'
            : rolls[p.key] || sustained.has(p.key) || ['innatespell', 'naturalweapon'].includes(p.key) ? 'major' : 'info'
        add(p.id, (p.on && p.sustain ? '● ' : '') + p.name + ' · ' + text(kind), p.key)
    }
    return actions
}

function prompt(title, content, ok = 'continue') {
    return foundry.applications.api.DialogV2.prompt({
        window: { title }, content, rejectClose: false,
        ok: { label: text(ok), callback: (_, button) => {
            if (button.form.reportValidity?.() === false) return
            return Object.fromEntries(new FormData(button.form))
        } }
    })
}

function menu(entries, current) {
    return '<select name="choice">' + entries.map(([id, name]) =>
        new Option(name, id, id === current, id === current).outerHTML).join('') + '</select>'
}

async function selectSpirit(actor) {
    const entries = [['', text('none')]]
    for (const token of game.scenes.current?.tokens?.values() ?? []) {
        if (spirit(token.actor) && token.actor.isOwner) entries.push([token.uuid, text('scene') + ' · ' + token.name])
    }
    for (const doc of game.actors.values()) {
        if (spirit(doc) && doc.isOwner) entries.push([doc.uuid, text('world') + ' · ' + doc.name])
    }
    const data = await prompt(text('select'), menu(entries, selected.get(actor.uuid)) + '<p>' + text('selectHint') + '</p>')
    if (!data || !entries.some(([id]) => id === data.choice)) return
    if (data.choice) selected.set(actor.uuid, data.choice)
    else selected.delete(actor.uuid)
    Hooks.callAll('forceUpdateTokenActionHud')
}

async function configure(actor, id, powers, preset) {
    if (id === 'profile') {
        const entries = [['auto', text('auto')], ['sheet', text('sheet')]]
        if (Object.hasOwn(standard, actor.system.spiritType)) entries.push(['standard', text('standard')])
        for (const [name, , force] of preset.named) entries.push([name, name + ' · F' + force])
        const data = await prompt(text('profile'), menu(entries, preset.saved) + '<p>' + text('profileHint') + '</p>', 'save')
        if (!data || !entries.some(([v]) => v === data.choice)) return
        await actor.setFlag(MODULE.ID, 'spiritProfile', data.choice)
    } else if (id === 'options' && preset.limit) {
        const content = preset.choices.map(key => `<label class="flexrow"><input type="checkbox" name="${key}"
            ${preset.extra.includes(key) ? 'checked' : ''}> ${label(key)}</label>`).join('')
        const data = await prompt(text('options'), '<p>' + text('optionalHint', { n: preset.limit }) + '</p>' + content, 'save')
        if (!data) return
        const choice = preset.choices.filter(key => data[key])
        if (choice.length > preset.limit) return warn('tooMany')
        await actor.setFlag(MODULE.ID, 'spiritOptions', choice)
    } else if (id === 'sustain') {
        const list = powers.filter(p => p.sustain)
        if (!list.length) return
        const data = await prompt(text('sustain'), menu(list.map(p => [p.id, text(p.on ? 'stop' : 'start') + ' · ' + p.name])))
        const p = list.find(entry => entry.id === data?.choice)
        if (!p) return
        if (!p.on && list.filter(entry => entry.on).length >= attribute(actor, 'mag')) return warn('tooMany')
        if (p.item) await p.item.update({ 'system.isSustained': !p.on })
        else await actor.setFlag(MODULE.ID, 'spiritSustained', list.filter(v => !v.item && (v === p ? !v.on : v.on)).map(v => v.id))
    }
    Hooks.callAll('forceUpdateTokenActionHud')
}

function number(id, value = 0, min = 0) {
    return `<div class="form-group"><label>${text(id)}</label><input type="number" step="1" min="${min}" name="${id}" value="${value}" required></div>`
}

const opposition = {
    accident: 'accident', fear: 'mental', movement: 'mental', compulsion: 'mental', influence: 'mental',
    petrification: 'petrification', binding: 'binding', bindingTouch: 'bindingTouch', astral: 'astral',
    elementalattack: 'physical', noxiousbreath: 'physical', corrosivespit: 'physical', engulf: 'physical',
    naturalweapon: 'physical', summoning: 'force', banishing: 'force'
}

export function validSpiritRequest(id, defense) {
    return Object.hasOwn(opposition, id) && defense === 'spirit.' + opposition[id]
}

export function spiritResponse(actor, defense) {
    const key = defense.slice('spirit.'.length)
    let test
    if (key === 'force') {
        if (!spirit(actor)) return []
        test = powerTest(actor, key)
    } else if (key === 'binding' || key === 'bindingTouch') {
        const skillId = key === 'binding' ? 'athletics' : 'close_combat'
        if (!actor.system.skills?.[skillId]) return []
        const pool = skill(actor, skillId) - attribute(actor, 'agi') + attribute(actor, 'rea')
        test = { skillId, attrib: 'rea', pool }
    } else if (key === 'physical' && actor.system.defensepool?.physical?.pool != null) {
        test = { pool: Number(actor.system.defensepool.physical.pool), vehicle: isVehicle(actor) }
    } else if (Object.hasOwn(defenses, key)) {
        test = pair(actor, ...defenses[key])
    }
    return test?.pool > 0 ? [{ ...test, name: text('resist.' + key) }] : []
}

export async function prepareSpirit(actor, token, action, inspect) {
    if (action === 'select' && conjurer(actor)) return selectSpirit(actor)
    if (action.includes('~')) {
        const [uuid, id] = action.split('~')
        if (!conjurer(actor) || uuid !== selected.get(actor.uuid)) return warn('unavailable')
        const current = ownedSpirit(uuid)
        if (!current) return warn('unavailable')
        actor = current.actor
        token = current.token
        action = id
    }
    let wild = false
    let key = action
    let name
    if (spirit(actor)) {
        const { powers, preset } = powerList(actor)
        if (['profile', 'options', 'sustain'].includes(action)) return configure(actor, action, powers, preset)
        wild = powers.some(p => p.key === 'wildspirit')
        const power = powers.find(p => p.id === action)
        if (power) {
            key = power.key
            name = power.name
            if (power.item && (inspect || !key || (!powerTest(actor, key) && key !== 'confusion'))) {
                power.item.sheet.render(true)
                return
            }
        } else if (action === 'drain' && !powers.some(p => p.key === 'innatespell')) return warn('unavailable')
        else if (!['astral', 'force', 'drain'].includes(action)) return warn('unavailable')
    } else if (!conjurer(actor) || !['summoning', 'banishing'].includes(action)) return warn('unavailable')
    name ??= text(key)
    const magic = attribute(actor, 'mag')
    let hint = text('hints.' + key, { magic, small: magic * 5, force: actor.system.rating })
    if (wild && !['wildspirit', 'force'].includes(key)) hint += ' ' + text('wildHint')
    const test = powerTest(actor, key)
    if (inspect || (!test && key !== 'confusion')) {
        await prompt(name, '<p>' + hint + '</p>', 'close')
        return
    }
    if (key === 'confusion') {
        // SR6 p. 222 describes net hits but does not specify the opposing pools.
        const data = await prompt(name, '<p>' + hint + '</p>' + number('gmPool', 1, 1))
        if (!data) return
        return { actor, token, test: { name, hint, pool: Number(data.gmPool) } }
    }
    if (key === 'search') {
        const data = await prompt(name, number('km') + number('ward') + number('concealer') +
            `<label><input type="checkbox" name="object"> ${text('object')}</label>`)
        if (!data) return
        test.threshold = 5 + Number(data.km) + 5 * data.ward + 3 * data.concealer + (data.object ? 5 : 0)
        test.interval = 10
        test.intervalScale = 'minute'
    }
    if (key === 'weathercontrol') Object.assign(test, { threshold: 10, interval: 30, intervalScale: 'minute' })
    if (key === 'binding') {
        const data = await prompt(name, menu(['los', 'touch', 'self'].map(id => [id, text(id)])))
        if (!data) return
        if (data.choice === 'self') {
            ui.notifications.info(text('selfHint'))
            return
        }
        if (data.choice === 'touch') key = 'bindingTouch'
    }
    if (key === 'movement') {
        const targets = Array.from(game.user.targets ?? [])
        const target = targets.length === 1 ? targets[0].actor : null
        const vehicle = isVehicle(target)
        const bod = vehicle && target.testUserPermission(game.user, 'OBSERVER') ? Number(target.system.bod) : 0
        const data = await prompt(name, menu(['unwilling', 'willing', 'vehicle'].map(id => [id, text(id)]),
            vehicle ? 'vehicle' : 'unwilling') + number('body', bod || 0))
        if (!data) return
        if (data.choice === 'willing') {
            ui.notifications.info(text('willingHint', { magic }))
            return
        }
        if (data.choice === 'vehicle') {
            if (!(data.body > 0)) return warn('needBody')
            test.threshold = Math.max(2, Math.ceil(data.body / 2))
            key = 'movementVehicle'
        }
    }
    if (!(test.pool > 0)) return warn('noPool')
    return { actor, token, test: { ...test, id: key, name, hint, opposition: opposition[key] && 'spirit.' + opposition[key] } }
}
