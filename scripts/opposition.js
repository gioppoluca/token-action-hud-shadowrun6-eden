import { spiritResponse, validSpiritRequest } from './spirit-powers.js'
import { prepareEdge } from './vehicle-edge.js'
import { backseatAward, prepareChase } from './chase.js'
import { MODULE } from './constants.js'
import { canDriveItem, hasOperator, isVehicle, isVehicleItem, linkedVehicle, vehicleLabel } from './vehicle-tests.js'
import { rollUtilityTest, utilityTests, vehicleResponses } from './utility-tests.js'

const text = (key, data = {}) => game.i18n.format(`tokenActionHud.shadowrun6.opposition.${key}`, data)
const pending = new Map()
const vehicleActions = ['opposedDriving', 'ram', 'ramChase', 'deadStop', 'establishLock', 'breakLock', 'pinpoint']
const escapeName = name => String(name).replace(/[&<>"'@\[\]{}]/g, c => `&#${c.charCodeAt(0)};`)

function recipient(actor) {
    const owners = game.users.filter(user => user.active && !user.isGM && actor.testUserPermission(user, 'OWNER'))
    if (isVehicle(actor) && actor.system.vehicle?.opMode !== 'autonomous') {
        const driver = game.actors.get(actor.system.vehicle?.belongs)
        const pilot = driver && (owners.find(user => user.character?.id === driver.id) ??
            owners.find(user => driver.testUserPermission?.(user, 'OWNER')))
        if (pilot) return pilot
    }
    return owners.find(user => user.character?.id === actor.id) ?? owners[0] ??
        (game.user.isGM ? game.user : game.users.activeGM)
}

function choose(title, labels) {
    const options = labels.map((name, i) => new Option(name, i).outerHTML).join('')
    return foundry.applications.api.DialogV2.prompt({
        window: { title },
        content: `<select name="choice">${options}</select><p class="hint">${text('privacy')}</p>`,
        ok: { label: text('continue'), callback: (event, button) => button.form.elements.choice.value },
        rejectClose: false
    })
}

// Eden starts toMessage asynchronously. Wait for this exact roll, including when dialogs overlap.
async function linkedRoll(actor, test, ref, onRoll) {
    clearTimeout(pending.get(ref)?.timer)
    const timer = setTimeout(() => pending.delete(ref), 15 * 60 * 1000)
    pending.set(ref, { timer, onRoll })
    try {
        return await rollUtilityTest(actor, test, ref)
    } catch (error) {
        clearTimeout(timer)
        pending.delete(ref)
        throw error
    }
}

Hooks.on('createChatMessage', (message, options, userId) => {
    if (userId !== game.user.id) return
    const roll = message.rolls?.[0]
    const data = roll?.configured ?? roll?.data
    const ref = String(data?.title ?? data?.actionText ?? '').match(/ · #([a-zA-Z0-9]{10})$/)?.[1]
    const entry = pending.get(ref)
    if (!entry) return
    pending.delete(ref)
    clearTimeout(entry.timer)
    entry.onRoll(message, data).catch(reportError)
})

function reportError(error) {
    console.error(MODULE.ID, error)
    ui.notifications.error(text('failed'))
}

function eligible(actor, action) {
    if (action === 'spirit.force') return actor.type?.toLowerCase() === 'spirit'
    if (action?.startsWith('spirit.') && isVehicle(actor)) return action === 'spirit.physical' && hasOperator(actor)
    if (!vehicleActions.includes(action)) return true
    if (isVehicle(actor)) return hasOperator(actor) &&
        (action !== 'deadStop' || actor.system.vehicle.opMode !== 'autonomous')
    return action !== 'opposedDriving' || Array.from(actor.items.values()).some(i => isVehicleItem(i) && canDriveItem(i))
}

function publicHits(message, ref) {
    if (!message?.isContentVisible || message.blind || message.whisper?.length) return
    const roll = message.rolls?.[0]
    const data = roll?.configured ?? roll?.data
    if (!String(data?.title ?? data?.actionText).endsWith(` · #${ref}`)) return
    if (Number.isInteger(roll.total) && roll.total >= 0) return roll.total
}

export async function rollWithTarget(actor, token, id) {
    if (id.startsWith('linked.')) {
        const [, vehicleId, ...parts] = id.split('.')
        const vehicle = game.actors.get(vehicleId)
        if (!linkedVehicle(actor, vehicle)) return ui.notifications.warn(text('invalid'))
        return rollWithTarget(vehicle, null, parts.join('.'))
    }
    const tests = utilityTests(actor, true)
    const selectedTest = tests.find(t => t.id === id)
    if (!selectedTest) return ui.notifications.warn(text('invalid'))
    const prepared = id === 'vehicleEdge' ? await prepareEdge(actor, tests) : selectedTest
    if (!prepared) return
    const test = prepared.id ? await prepareChase(actor, prepared) : prepared
    if (!test) return
    return rollTestWithTarget(actor, token, test)
}

export async function rollTestWithTarget(actor, token, test) {
    if (test.bank) {
        return linkedRoll(actor, test, foundry.utils.randomID(10), async (message, data) => {
            if (!message.isContentVisible || message.blind) return
            const award = backseatAward(test, message.rolls[0].total, Number(data.threshold ?? test.threshold))
            if (award) ui.notifications.info(award)
        })
    }
    if (vehicleActions.includes(test.opposition) && test.pool <= 0) return ui.notifications.warn(vehicleLabel('noPool'))
    const source = token?.document ?? token ?? actor
    const selected = test.opposition ? Array.from(game.user.targets ?? []).filter(t =>
        t.actor && t.document.uuid !== source.uuid && (token || t.actor !== actor)
    ) : []
    const targets = selected.filter(t => eligible(t.actor, test.opposition))
    if (selected.length && !targets.length) ui.notifications.warn(text('unavailable'))
    if (!targets.length) return rollUtilityTest(actor, test)

    const labels = targets.map(t => text('ask', { name: t.name }))
    const index = await choose(test.name, [...labels, text('solo')])
    if (index == null || index === false) return
    if (Number(index) === targets.length) return rollUtilityTest(actor, test)

    const target = targets[index].document
    if (!target.actor || !recipient(target.actor)) {
        ui.notifications.warn(text('unavailable'))
        return rollUtilityTest(actor, test)
    }

    const ref = foundry.utils.randomID(10)
    return linkedRoll(actor, test, ref, async (message, data) => {
        const defender = fromUuidSync(target.uuid)
        const user = defender?.actor && recipient(defender.actor)
        if (!user || !fromUuidSync(source.uuid) || !eligible(defender.actor, test.opposition)) {
            return ui.notifications.warn(text('unavailable'))
        }

        // Use the attribute confirmed in Eden, which can differ from the HUD shortcut.
        let defense = test.opposition
        if (test.skillId === 'influence' && data.attrib) {
            defense = /(^|\.)(log|logic)(\.pool)?$/.test(data.attrib) ? 'logicalResistance' : 'socialResistance'
        }
        const request = { ref, source: source.uuid, target: target.uuid, recipient: user.id,
            actionId: test.id, defense, rollId: message.id }
        const caption = [source.name, defender.name].map(escapeName).join(' → ')
        const lines = [`<strong>${escapeName(test.name)}</strong> · #${ref}`, caption]
        if (vehicleActions.includes(defense) && defense !== 'opposedDriving') lines.push(text(`${defense}Hint`))
        if (['ram', 'ramChase'].includes(defense) && test.impact && publicHits(message, ref) != null) {
            lines.push(text('impact', { dv: test.impact }))
        }
        await ChatMessage.create({
            whisper: [...new Set([game.user.id, user.id])],
            content: lines.join('<br>'),
            flags: { [MODULE.ID]: { request } }
        })
    })
}

function answered(message) {
    return game.messages.some(m => m.author?.id === game.user.id && m.flags[MODULE.ID]?.replyTo === message.id)
}

function defenderFor(message, request) {
    if (!/^[a-zA-Z0-9]{10}$/.test(request.ref) || !message.author || !message.isContentVisible) return
    if (request.recipient !== game.user.id || !message.whisper.includes(game.user.id)) return
    const source = fromUuidSync(request.source)
    const attacker = source?.actor ?? source
    if (vehicleActions.includes(request.defense)) {
        if (typeof request.actionId !== 'string' || request.actionId.split('.')[0] !== request.defense) return
    } else if (validSpiritRequest(request.actionId, request.defense)) {
        if (request.defense !== 'spirit.force' && attacker?.type?.toLowerCase() !== 'spirit') return
    } else if (!['socialResistance', 'logicalResistance', 'stealth', 'perception'].includes(request.defense)) return
    const target = fromUuidSync(request.target)
    if (attacker?.documentName !== 'Actor' || !attacker.testUserPermission(message.author, 'OWNER')) return
    if (target?.documentName === 'Token' && target.actor?.isOwner && target !== source) return target
}

async function respond(message, request, button) {
    const target = defenderFor(message, request)
    if (!target) return ui.notifications.warn(text('invalid'))
    const vehicleAction = vehicleActions.includes(request.defense)
    const shadowing = ['keepContact', 'avoidDetection'].includes(request.actionId)
    if (vehicleAction && isVehicle(target.actor) && !hasOperator(target.actor)) {
        return ui.notifications.warn(vehicleLabel('missingPilot'))
    }
    const power = validSpiritRequest(request.actionId, request.defense)
    const tests = power ? spiritResponse(target.actor, request.defense) : vehicleAction ? vehicleResponses(target.actor, request.defense)
        : utilityTests(target.actor).filter(t => t.id === request.defense ||
            (t.skillId === request.defense && t.owned && !t.attrib))
    if (!tests.length) return ui.notifications.warn(text('invalid'))
    const index = await choose(`${text('response', { name: target.name })} · #${request.ref}`,
        tests.map(test => `${test.name} (${test.pool})`))
    if (index == null || index === false || answered(message) || !defenderFor(message, request)) return

    const damage = ['ram', 'ramChase'].includes(request.defense) && tests[index].impact
    // Closing Eden's native dialog can leave its promise unsettled. Keep the request retryable.
    linkedRoll(target.actor, tests[index], request.ref, async rollMessage => {
        if (answered(message) || !defenderFor(message, request)) return
        const lines = [`<strong>${escapeName(target.name)}</strong> · #${request.ref}`, text('rolled')]
        if (vehicleAction || shadowing || power) {
            const attack = publicHits(game.messages.get(request.rollId), request.ref)
            const defense = publicHits(rollMessage, request.ref)
            if (attack != null && defense != null) lines.push(text('hits', { attack, defense }))
            if (damage && defense != null) lines.push(text('recoil', { dv: damage }))
        }
        await ChatMessage.create({
            whisper: [...new Set([message.author.id, game.user.id])],
            content: lines.join('<br>'),
            flags: { [MODULE.ID]: { replyTo: message.id, rollId: rollMessage.id } }
        })
        button.disabled = true
        button.textContent = text('answered')
    }).catch(reportError)
}

function renderRequest(message, html) {
    const request = message.flags[MODULE.ID]?.request
    if (!request || request.recipient !== game.user.id || !message.isContentVisible) return
    const content = (html[0] ?? html).querySelector('.message-content')
    if (!content || content.querySelector('.tah-sr6-response')) return
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'tah-sr6-response'
    button.disabled = answered(message)
    button.textContent = text(button.disabled ? 'answered' : 'respond')
    button.addEventListener('click', async event => {
        event.stopPropagation()
        if (answered(message)) return
        button.disabled = true
        try {
            await respond(message, request, button)
        } catch (error) {
            reportError(error)
        } finally {
            button.disabled = answered(message)
        }
    })
    content.append(button)
}

Hooks.once('init', () => {
    Hooks.on(game.release.generation >= 13 ? 'renderChatMessageHTML' : 'renderChatMessage', renderRequest)
})
