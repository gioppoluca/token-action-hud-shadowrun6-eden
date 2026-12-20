// SR6 pp. 147–148. Optional powers are chosen at summoning, never granted by Force alone.
export const standard = {
    air: 'accident astralform concealment confusion engulf.air materialization movement sapience search',
    beasts: 'animalcontrol astralform enhancedsenses.animal fear materialization movement sapience',
    earth: 'astralform binding guard materialization movement sapience search',
    fire: 'accident astralform confusion elementalattack.fire energyaura.fire engulf.fire materialization sapience',
    kin: 'accident astralform concealment confusion enhancedsenses.kin guard influence materialization sapience search',
    water: 'astralform concealment confusion engulf.water materialization movement sapience search'
}

export const optional = {
    air: 'elementalattack.cold elementalattack.electricity energyaura fear guard noxiousbreath psychokinesis',
    beasts: 'concealment confusion guard naturalweapon.clawbite noxiousbreath search venom',
    earth: 'concealment confusion elementalattack.chemical engulf.earth fear',
    fire: 'fear guard noxiousbreath search',
    kin: 'fear innatespell movement psychokinesis',
    water: 'accident binding elementalattack.cold energyaura.cold guard weathercontrol'
}

// Astral Ways pp. 46–55 and 141–143. Reference powers only. Eden owns the actor's actual statistics.
export const astralWays = [
    ['Ardor', 'fire', 4, 'accident astralform confusion elementalattack.fire energyaura.fire materialization sapience shadowcloak'],
    ['Argil', 'earth', 2, 'astralform binding guard innatespell.agony materialization search'],
    ['Bise', 'air', 5, 'accident astralform concealment confusion elementalattack.electricity guard materialization movement search'],
    ['Bole', 'earth', 4, 'astralform binding concealment innatespell.rambarrier materialization movement petrification search'],
    ['Borea', 'air', 4, 'astralform concealment confusion energyaura.cold guard materialization movement sapience search'],
    ['Brume', 'water', 4, 'astralform energyaura.cold innatespell.fashion innatespell.makeover materialization movement sapience search'],
    ['Drumlin', 'earth', 4, 'astralform concealment guard materialization movement naturalweapon.stonefists sapience search'],
    ['Dust Devil', 'air', 5, 'accident astralform binding concealment confusion energyaura.electricity fear materialization movement search'],
    ['Earth Gnome', 'earth', 4, 'astralform binding elementalattack.chemical guard materialization movement sapience search'],
    ['Empyrean', 'fire', 4, 'accident astralform confusion elementalattack.fire energyaura.fire engulf.fire materialization movement sapience'],
    ['Errhine', 'fire', 7, 'accident astralform confusion elementalattack.fire energyaura.fire guard materialization movement'],
    ['Esker', 'water', 3, 'astralform concealment confusion energyaura.cold materialization movement search weathercontrol'],
    ['Firn', 'water', 4, 'astralform concealment confusion elementalattack.cold guard materialization movement sapience search'],
    ['Gabbro', 'earth', 5, 'astralform concealment elementalattack.chemical guard materialization movement search'],
    ['Hyetal', 'water', 5, 'accident astralform concealment confusion engulf.water guard materialization movement search'],
    ['Jökulhlaup', 'water', 10, 'astralform concealment confusion elementalattack.cold energyaura.cold engulf.water fear materialization movement search'],
    ['Kaolin', 'earth', 4, 'astralform binding guard materialization movement naturalweapon.ceramicfists sapience search'],
    ['Khamsin', 'fire', 4, 'accident astralform confusion elementalattack.fire energyaura.fire engulf.fire fear materialization sapience'],
    ['Marl', 'earth', 8, 'astralform concealment binding engulf.earth guard materialization movement search'],
    ['Midden', 'earth', 3, 'astralform binding guard materialization movement search'],
    ['Mote', 'fire', 2, 'accident astralform confusion elementalattack.fire innatespell.elementalarmor materialization'],
    ['Névé', 'water', 4, 'astralform binding concealment confusion elementalattack.cold materialization movement sapience weathercontrol'],
    ['Phlogiston', 'fire', 6, 'accident astralform confusion energyaura.fire guard materialization noxiousbreath search'],
    ['Punkah', 'air', 4, 'astralform concealment confusion materialization movement psychokinesis sapience search silence'],
    ['Salamander', 'fire', 4, 'accident astralform concealment confusion elementalattack.fire energyaura.fire materialization realisticform.salamander search'],
    ['Silap', 'air', 10, 'accident astralform concealment confusion elementalattack.cold energyaura.electricity materialization movement search weathercontrol'],
    ['Simoon', 'air', 8, 'accident astralform concealment confusion engulf.air innatespell.phantasm materialization movement noxiousbreath search silence'],
    ['Sjörå', 'water', 4, 'accident astralform concealment elementalattack.cold materialization movement sapience search weathercontrol'],
    ['Suttee', 'fire', 5, 'accident astralform confusion elementalattack.fire energyaura.fire engulf.fire fear materialization sapience'],
    ['Sylph', 'air', 4, 'accident astralform concealment psychokinesis elementalattack.cold innatespell.levitate materialization movement sapience search'],
    ['Undine', 'water', 4, 'astralform concealment confusion elementalattack.cold materialization mistform movement sapience search'],
    ['Vadose', 'water', 5, 'armor.2 astralform concealment confusion engulf.water materialization movement sapience search'],
    ['Welkin', 'air', 2, 'accident astralform concealment confusion engulf.air materialization movement noxiousbreath silence'],
    ['Zephyr', 'air', 6, 'accident astralform concealment confusion energyaura.cold fear materialization movement naturalweapon search'],
    ['Prehistoric Piranha', 'beasts', 3, 'armor.3 enhancedsenses.animal movement mysticarmor.3 naturalweapon.bite sapience wildspirit'],
    ['Archaeopteryx', 'beasts', 4, 'armor.4 confusion enhancedsenses.animal movement mysticarmor.4 naturalweapon.bite sapience search wildspirit'],
    ['Raptor', 'beasts', 5, 'armor.5 concealment confusion enhancedsenses.animal materialization mysticarmor.5 naturalweapon.clawbite sapience wildspirit'],
    ['Plesiosaur', 'beasts', 7, 'animalcontrol armor.7 enhancedsenses.animal elementalattack.cold fear movement mysticarmor.7 naturalweapon.bite quake sapience wildspirit'],
    ['Pterosaur', 'beasts', 7, 'armor.7 enhancedsenses.animal elementalattack.electricorfire guard movement mysticarmor.7 naturalweapon.clawbite sapience search wildspirit'],
    ['Ankylosaur', 'beasts', 8, 'enhancedsenses.animal guard hardenedarmor.8 hardenedmysticarmor.8 naturalweapon.tail sapience wildspirit'],
    ['Stegosaur', 'beasts', 8, 'enhancedsenses.animal guard hardenedarmor.4 hardenedmysticarmor.4 naturalweapon.spikedtail sapience wildspirit'],
    ['Ceratops', 'beasts', 9, 'enhancedsenses.animal guard hardenedarmor.5 hardenedmysticarmor.5 materialization naturalweapon.horns sapience wildspirit'],
    ['Crocosaurus Rex', 'beasts', 9, 'concealment enhancedsenses.animal engulf.earth fear hardenedarmor.5 hardenedmysticarmor.5 movement naturalweapon.bite sapience wildspirit'],
    ['Carnosaur', 'beasts', 10, 'animalcontrol armor.10 enhancedsenses.animal engulf.earth fear materialization mysticarmor.10 naturalweapon.bitetail sapience wildspirit'],
    ['Sauropod', 'beasts', 12, 'armor.12 enhancedsenses.animal guard mysticarmor.12 naturalweapon.tail sapience wildspirit']
]
