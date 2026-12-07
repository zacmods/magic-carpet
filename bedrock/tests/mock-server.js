// A small imitation of @minecraft/server: enough to load Zac's Magic Carpet's script and use the whistle.
export const GameMode = { Survival: "Survival", Creative: "Creative" };
export const EquipmentSlot = { Mainhand: "Mainhand" };
export const InputButton = { Jump: "Jump" };
export const ButtonState = { Pressed: "Pressed", Released: "Released" };
export const InputPermissionCategory = { Jump: 6, Dismount: 9 };
export const CommandPermissionLevel = { Any: 0 };
export const CustomCommandStatus = { Success: 0, Failure: 1 };
export class EnchantmentType { constructor(id) { this.id = id; } }
export class ItemStack { constructor(typeId, amount = 1) { this.typeId = typeId; this.amount = amount; } }

export const sounds = [];
const dimension = {
  id: "minecraft:overworld",
  getEntities: () => [],
  playSound: (id, location, opts) => sounds.push({ id, location, opts }),
};

export class Player {
  constructor(name) {
    this.name = name; this.id = `id-${name}`; this.dimension = dimension; this.location = { x: 0, y: 64, z: 0 };
    this.actionBar = []; this.isOnGround = true;
    this.onScreenDisplay = { setActionBar: (t) => this.actionBar.push(t) };
    this.inputPermissions = { setPermissionCategory: () => {} };
    this.hand = undefined; this.mode = GameMode.Survival;
  }
  getComponent(id) {
    if (id === "minecraft:equippable") return { getEquipment: () => this.hand, setEquipment: (_slot, s) => { this.hand = s; } };
    return undefined;
  }
  getGameMode() { return this.mode; }
  getDynamicProperty() { return undefined; }
  setDynamicProperty() {}
  playSound() {}
}

export class Carpet {
  constructor(color) { this.typeId = "zacs_magic_carpet:magic_carpet"; this.isValid = true; this.props = { "zacs_magic_carpet:color": color }; this.dimension = dimension; this.location = { x: 0, y: 64, z: 2 }; }
  getProperty(k) { return this.props[k]; }
  setProperty(k, v) { this.props[k] = v; }
}

function signal() {
  const handlers = [];
  return { subscribe: (h) => handlers.push(h), fire: (e) => handlers.forEach((h) => h(e)) };
}

export const world = {
  beforeEvents: { playerInteractWithBlock: signal(), itemUse: signal(), playerInteractWithEntity: signal() },
  afterEvents: { entityHurt: signal(), playerSpawn: signal(), playerLeave: signal() },
  getAllPlayers: () => [],
  getDimension: () => dimension,
  getEntity: () => undefined,
};

const queue = [];
const intervals = [];
export const registry = { commands: {} };
export const system = {
  currentTick: 0,
  run: (fn) => queue.push({ fn, at: system.currentTick }),
  runTimeout: (fn, delay = 0) => queue.push({ fn, at: system.currentTick + delay }),
  runInterval: (fn) => intervals.push(fn),
  beforeEvents: { startup: signal() },
};

export function startup() {
  system.beforeEvents.startup.fire({
    customCommandRegistry: { registerCommand: (def, fn) => { registry.commands[def.name] = { def, fn }; } },
  });
}

export function step(n = 1) {
  for (let i = 0; i < n; i++) {
    for (const job of queue.filter((j) => j.at <= system.currentTick)) {
      queue.splice(queue.indexOf(job), 1);
      job.fn();
    }
    intervals.forEach((fn) => fn());
    system.currentTick++;
  }
}
