import { linkedWeapon } from './vehicle-edge.js'
import { prepareWorkshop } from './workshop.js'
import { addChaseTests } from './chase.js'
import { addVehicleTests, isVehicle, prepareWeaponRoll, rollVehicleTest, sensorTest, vehicleLabel } from './vehicle-tests.js'
import { Utils } from './utils.js'

const label = (id, fallback) => Utils.localize(`tokenActionHud.shadowrun6.utilityTests.${id}`, fallback)

function property(actor, path) {
    const value = foundry.utils.getProperty(actor.system, path)
    if (value != null) return value
    try {
        return actor.getSystemProperty?.(path)
    } catch {
        return undefined
    }
}

export function attribute(actor, id) {
    const mapped = game.sr6?.config?.ATTRIBUTE_TO_V2?.[id] ?? CONFIG.SR6?.ATTRIBUTE_TO_V2?.[id]
    const value = (mapped && actor.system.attributes?.[mapped]) ?? property(actor, `attributes.${id}`)
    return Number(value?.pool ?? value?.value ?? value)
}

export function specializationPool(actor, skillId, skill, spec, owned) {
    if (!spec || !owned) return Number(skill.pool ?? actor._getSkillPool?.(skillId))
    if (spec === skill.expertise && skill.poolE != null) return Number(skill.poolE)
    if (spec === skill.specialization && skill.poolS != null) return Number(skill.poolS)
    return Number(actor._getSkillPool?.(skillId, spec) ?? skill.pool)
}

function canAssense(actor) {
    if (actor.type?.toLowerCase() === 'spirit') return true
    const type = property(actor, 'mortype')
    if (['magician', 'aspectedmagician'].includes(type)) return attribute(actor, 'mag') !== 0
    const adept = ['adept', 'mysticadept'].includes(type) && attribute(actor, 'mag') !== 0
    for (const item of actor.items?.values() ?? []) {
        if (item.type !== 'adeptpower' && item.type !== 'critterpower') continue
        const keys = [item.system?.genesisID, item.name].map(key => String(key).toLowerCase().replace(/[\s_-]/g, ''))
        if (adept && item.type === 'adeptpower' && keys.some(k => ['astralperception', 'percezioneastrale'].includes(k))) return true
        if (item.type === 'critterpower' && keys.some(k => ['dualnatured', 'astralform', 'duplicenatura', 'doppianatura', 'formaastrale'].includes(k))) return true
    }
    return false
}

function firstAidEssence() {
    const targets = Array.from(game.user.targets ?? [])
    const patient = targets.length === 1 ? targets[0].actor : null
    if (!patient?.testUserPermission(game.user, 'OBSERVER')) return
    const essence = property(patient, 'essence')
    const value = Number.parseFloat(essence?.pool ?? essence?.value ?? essence)
    if (Number.isFinite(value)) return value
}

// Eden hides the threshold controls of simple tests in the extended-test section.
const thresholdRolls = new WeakMap()
Hooks.on('renderRollDialog', (app, html) => {
    if (!thresholdRolls.has(app.prepared)) return
    const root = html.querySelectorAll ? html : html[0]
    // Eden 4.0.11 has no seconds option. Add it only to this roll, without mutating CONFIG.
    if (app.prepared.intervalScale === 'second') {
        const scale = root.querySelector('select[name="interval_scale"]')
        if (scale && !scale.querySelector('option[value="second"]')) {
            scale.add(new Option(Utils.localize('tokenActionHud.shadowrun6.workshop.second'), 'second'))
            scale.value = 'second'
        }
    }
    root.querySelectorAll('.threshold.needed-for-extended').forEach(el => el.classList.remove('hidden'))
    const hint = thresholdRolls.get(app.prepared)
    if (!hint) return
    const note = document.createElement('p')
    note.className = 'hint'
    note.textContent = hint
    root.querySelector('#rolldia-checkText')?.after(note)
})

export function utilityTests(actor, showZero = false) {
    const tests = []
    function add(test) {
        if (test.tool || (Number.isFinite(test.pool) && (test.pool > 0 || showZero))) tests.push(test)
    }
    addVehicleTests(actor, add)
    if (!isVehicle(actor) || tests.length) {
        add({ id: 'vehicleEdge', group: 'driving', tool: true, name: Utils.localize('tokenActionHud.shadowrun6.vehicleEdge.title') })
    }
    if (isVehicle(actor)) {
        if (tests.length) addChaseTests(actor, tests, add, driverNavigation(actor))
        return tests
    }

    if (actor.system.skills?.engineering || actor.system.skills?.electronics || game.user.isGM) {
        add({ id: 'workshop', group: 'driving', tool: true, name: Utils.localize('tokenActionHud.shadowrun6.workshop.title') })
    }
    add({ ...onFoot(actor, 'breakOnFoot'), id: 'breakLock', group: 'vehicleSensors', opposition: 'breakLock' })

    function skillTests(group, skillId, opposition, standard, logical = {}) {
        const skill = property(actor, `skills.${skillId}`)
        if (!skill) return
        const catalog = CONFIG.SR6?.skill_special?.[skillId] ?? {}
        const owned = [skill.specialization, skill.expertise]
        for (const extra of skill.expandedSpecializations ?? []) {
            owned.push(typeof extra === 'string' ? extra : extra?.id ?? extra?.name)
        }
        const specs = new Set(['', ...standard, ...owned.filter(s => typeof s === 'string' && s)])
        if (skillId === 'outdoors' && specs.has('tracking')) specs.delete('')
        for (const spec of specs) {
            if (skillId === 'outdoors' && spec && !spec.startsWith('tracking')) continue
            if (skillId === 'stealth' && spec === 'disguise') continue
            const id = spec ? `${skillId}.${encodeURIComponent(spec).replaceAll('.', '%2E')}` : skillId
            const fallback = String(spec).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
            const name = spec ? label(spec, Utils.localize(catalog[spec] ?? `shadowrun6.special.${skillId}.${spec}`, fallback))
                : label(skillId === 'outdoors' ? 'tracking' : skillId)
            const specialized = Boolean(spec) && owned.includes(spec)
            const pool = specializationPool(actor, skillId, skill, spec, specialized)
            const test = { group, id, skillId, spec, name, pool, owned: specialized,
                opposition: spec === 'instruction' ? undefined : opposition }
            add(test)
            if (Object.hasOwn(logical, spec)) {
                const primary = skillId === 'influence' ? 'cha' : 'int'
                add({ ...test, id: `${id}.log`, name: label(logical[spec]), attrib: 'log',
                    pool: pool - attribute(actor, primary) + attribute(actor, 'log'),
                    opposition: skillId === 'influence' ? 'logicalResistance' : undefined })
            }
        }
    }

    const catalog = CONFIG.SR6?.skill_special ?? {}
    const con = catalog.con ? Object.keys(catalog.con) : ['acting', 'disguise', 'impersonation', 'performance']
    const influence = catalog.influence ? Object.keys(catalog.influence) : ['etiquette', 'instruction', 'intimidation', 'leadership', 'negotiation']
    skillTests('social', 'con', 'socialResistance', con)
    skillTests('social', 'influence', 'socialResistance', influence, {
        '': 'logicalArgument', negotiation: 'logicalNegotiation', leadership: 'logicalLeadership'
    })
    for (const [id, secondary] of [['socialResistance', 'int'], ['logicalResistance', 'log']]) {
        add({ group: 'socialDefense', id, name: label(id), secondary,
            pool: attribute(actor, 'wil') + attribute(actor, secondary) })
    }
    for (const id of ['composure', 'judge_intentions']) {
        const derived = property(actor, `derived.${id}`)
        if (derived != null) add({ group: 'socialDefense', id, name: label(id), pool: Number(derived.pool ?? derived.value ?? derived) })
    }

    skillTests('stealth', 'stealth', 'perception', ['sneaking', 'camouflage', 'palming'])
    skillTests('investigation', 'perception', 'stealth', ['visual', 'aural', 'tactile'], { '': 'patterns' })
    skillTests('investigation', 'outdoors', undefined, [])

    function skillAction(group, id, skillId, spec, threshold = 0) {
        const skill = property(actor, `skills.${skillId}`)
        if (!skill) return
        const rank = Number(skill.rank ?? skill.points)
        if (id === 'firstAid' && rank === 0) return
        const owned = spec && (spec === skill.specialization || spec === skill.expertise ||
            skill.expandedSpecializations?.some(extra => (extra?.id ?? extra?.name ?? extra) === spec))
        let pool = specializationPool(actor, skillId, skill, spec, owned)
        if (id === 'climb') pool += attribute(actor, 'str') - attribute(actor, 'agi')
        // Assensing specifically allows an untrained test (SR6 p. 159).
        if (id === 'assensing' && rank === 0 && !pool) {
            pool = attribute(actor, 'int') - 1 + Number(skill.modifier ?? skill.mod ?? 0)
        }
        add({ group, id, name: label(id), skillId, spec, pool, threshold, attrib: id === 'climb' ? 'str' : undefined })
    }

    skillAction('exploration', 'sprint', 'athletics', 'sprinting')
    skillAction('exploration', 'climb', 'athletics', 'climbing', 3)
    skillAction('exploration', 'swim', 'athletics', 'swimming', 2)
    skillAction('exploration', 'escape', 'athletics')
    skillAction('exploration', 'navigation', 'outdoors', 'navigation')
    skillAction('exploration', 'survival', 'outdoors', 'survival')
    add({ group: 'utility', id: 'surprise', name: label('surprise'), primary: 'rea', secondary: 'int',
        pool: attribute(actor, 'rea') + attribute(actor, 'int'), threshold: 3 })
    skillAction('utility', 'firstAid', 'biotech', 'first_aid')
    if (canAssense(actor)) skillAction('utility', 'assensing', 'astral')
    addChaseTests(actor, tests, add)
    return tests
}

function driverNavigation(actor) {
    if (actor.system.vehicle.opMode === 'autonomous') return
    const driver = game.actors.get(actor.system.vehicle.belongs)
    if (!driver?.isOwner || isVehicle(driver)) return
    const skill = property(driver, 'skills.outdoors')
    if (!skill) return
    const owned = [skill.specialization, skill.expertise].includes('navigation') ||
        skill.expandedSpecializations?.some(extra => (extra?.id ?? extra?.name ?? extra) === 'navigation')
    return { driver, skillId: 'outdoors', spec: 'navigation',
        pool: specializationPool(driver, 'outdoors', skill, 'navigation', owned) }
}

function onFoot(actor, id) {
    return { id, name: vehicleLabel(id), primary: 'rea', secondary: 'int',
        pool: attribute(actor, 'rea') + attribute(actor, 'int') }
}

// Rebuild the choices on the defender's client. No dice pools come from the request.
export function vehicleResponses(actor, action) {
    if (action === 'breakLock' || action === 'pinpoint') {
        const test = sensorTest(actor, action, true)
        return test?.pool > 0 ? [test] : []
    }
    const tests = utilityTests(actor)
    if (action === 'establishLock' && isVehicle(actor) && actor.system.vehicle.opMode === 'autonomous') {
        return tests.filter(t => t.id === 'evasion')
    }
    if (action === 'deadStop') return tests.filter(t => t.id === 'deadStop')
        .map(t => ({ ...t, name: label('navigation') }))
    const ram = action === 'ram' || action === 'ramChase'
    const choices = tests.filter(t => t.opposition === (action === 'ramChase' ? 'ramChase' : 'opposedDriving'))
    if (action === 'opposedDriving') return choices
    const response = vehicleLabel(ram ? 'evadeRam' : 'evadeLock')
    for (const choice of choices) choice.name = response + choice.suffix
    if (!isVehicle(actor)) {
        const foot = onFoot(actor, ram ? 'dodgeRam' : 'dodgeLock')
        const body = attribute(actor, 'bod')
        if (body > 0) foot.impact = Math.ceil(body / 4)
        if (foot.pool > 0) choices.unshift(foot)
    }
    return choices
}

export async function rollUtilityTest(actor, test, ref) {
    if (test.id === 'workshop') {
        test = await prepareWorkshop(actor, test)
        if (!test) return
        if (test.skillId) {
            const skill = property(actor, 'skills.' + test.skillId)
            const spec = test.spec
            const owned = spec && (spec === skill.specialization || spec === skill.expertise ||
                skill.expandedSpecializations?.some(extra => (extra?.id ?? extra?.name ?? extra) === spec))
            test.pool = specializationPool(actor, test.skillId, skill, spec, owned) + test.bonus
            if (test.attrib !== 'log') test.pool += attribute(actor, test.attrib) - attribute(actor, 'log')
        } else if (test.secondary) {
            test.pool = attribute(actor, test.primary) + attribute(actor, test.secondary)
        }
        if (!Number.isFinite(test.pool) || test.pool <= 0) return ui.notifications.warn(vehicleLabel('noPool'))
    }
    if (test.driver) actor = test.driver
    if (test.vehicle) return rollVehicleTest(actor, test, ref, thresholdRolls)
    if (test.edgeWeapon) {
        const { link, name, hint } = test
        const item = link ? linkedWeapon(test.edgeWeapon, link.ar, link.dv) : test.edgeWeapon
        const roll = await prepareWeaponRoll(actor, item, test.bonus)
        if (!roll) return
        roll.title = name
        roll.threshold = test.threshold
        roll.dialogConfig = { ...roll.dialogConfig, useThreshold: true }
        const detail = link ? ' · AR +' + link.ar + ' · DV +' + link.dv : ''
        thresholdRolls.set(roll, name + detail + ' — ' + hint)
        return actor.rollItem(roll)
    }
    const types = await Utils.importRollTypes()
    if (test.edgeDefense) {
        if (!(test.pool > 0)) return ui.notifications.warn(vehicleLabel('noPool'))
        const roll = new types.DefenseRoll(test.threshold, 'physical')
        roll.defendedWith = 'physical'
        roll.damage = 0
        roll.allowBuyHits = false
        roll.performer = actor.system
        roll.title = roll.actionText = roll.checkText = test.name
        roll.pool = test.pool
        thresholdRolls.set(roll, test.hint)
        return actor.rollCommonCheck(roll, { useThreshold: true, useModifier: true,
            useWoundModifier: false, useSustainedSpellModifier: false })
    }
    const roll = test.skillId ? new types.SkillRoll(actor.system, test.skillId) : new types.PreparedRoll()
    // Eden 4.0.11 uses attribute paths as the values of the roll dialog's selector.
    const options = game.sr6?.config?.ATTRIBUTE_SELECT_OPTIONS ?? CONFIG.SR6?.ATTRIBUTE_SELECT_OPTIONS
    const attribName = id => {
        const code = /^system\.attributes\.(\w+)\.pool$/.exec(id)?.[1] ?? id
        return Utils.localize(options?.[id] ?? `attrib.${code}`, String(code).toUpperCase())
    }
    roll.title = test.name + (ref ? ` · #${ref}` : '')
    roll.actionText = roll.title
    roll.checkText = test.name
    if (test.skillId) {
        roll.skillSpec = test.spec || undefined
        if (test.attrib) {
            const path = `system.attributes.${test.attrib}.pool`
            roll.attrib = options?.[path] ? path : test.attrib
        }
        const skill = Utils.localize(`skill.${test.skillId}`, test.skillId)
        roll.checkText = `${skill} + ${attribName(roll.attrib)}`
    } else {
        roll.rollType = types.RollType.Common
        if (test.secondary) roll.checkText = `${attribName(test.primary ?? 'wil')} + ${attribName(test.secondary)}`
    }
    if (test.threshold !== undefined) roll.threshold = test.threshold
    if (test.interval) {
        roll.extended = true
        roll.interval = test.interval
        roll.intervalScale = test.intervalScale
    }
    if (test.id === 'firstAid') {
        const essence = firstAidEssence()
        if (essence !== undefined) roll.threshold = Math.max(0, 5 - Math.ceil(essence))
        const hint = essence === undefined ? label('manualEssence') : essence === 6 ? label('naturalHit') : ''
        thresholdRolls.set(roll, `${hint} ${label('noKit')}`.trim())
    } else if (test.hint) {
        thresholdRolls.set(roll, test.hint)
    } else if (test.id === 'escape' || test.threshold > 0) {
        thresholdRolls.set(roll, test.id === 'escape' ? label('restraints') : '')
    }
    // Eden's rollSkill resets the pool to the primary attribute even when LOG or STR was selected.
    roll.pool = test.pool
    roll.allowBuyHits = !test.security && !test.fixedPool
    roll.performer = actor.system
    if (test.security || test.fixedPool) return actor.rollCommonCheck(roll, { useModifier: false, useThreshold: !!test.threshold,
        useWoundModifier: false, useSustainedSpellModifier: false })
    return actor.rollCommonCheck(roll, { useModifier: true, useThreshold: true })
}
