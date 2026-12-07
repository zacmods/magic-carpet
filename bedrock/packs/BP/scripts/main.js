// Zac's Magic Carpet for Minecraft Bedrock: flight, durability, enchantments, Loyalty (catch and call).
import {
	world,
	system,
	ItemStack,
	EnchantmentType,
	EquipmentSlot,
	InputButton,
	ButtonState,
	InputPermissionCategory,
	GameMode,
	Player,
	CommandPermissionLevel,
	CustomCommandStatus,
} from "@minecraft/server";
import { CarpetPhysics, MAX_SPEED } from "./physics.js";

const CARPET = "zacs_magic_carpet:magic_carpet";
const WHISTLE = "zacs_magic_carpet:carpet_whistle";
const DATA = "zacs_magic_carpet:data";
const ITEM_ENCH = "zacs_magic_carpet:ench";
const COLORS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];
const DEFAULT_COLOR = 14;
const MAX_DURABILITY = 1250;
const WORN_OUT = MAX_DURABILITY - 1; // damage at which the carpet is worn out (it never breaks)

/** Enchantments a carpet can have. Unbreaking and Mending also live on the item as real enchantments. */
const ENCHANTS = {
	unbreaking: { max: 3, name: "Unbreaking" },
	mending: { max: 1, name: "Mending" },
	loyalty: { max: 3, name: "Loyalty" },
	protection: { max: 4, name: "Protection" },
	fire_protection: { max: 4, name: "Fire Protection" },
	blast_protection: { max: 4, name: "Blast Protection" },
	projectile_protection: { max: 4, name: "Projectile Protection" },
};
const REAL_ENCHANTS = ["unbreaking", "mending"];
const EXTRA_ENCHANTS = ["loyalty", "protection", "fire_protection", "blast_protection", "projectile_protection"];
const ROMAN = ["", "I", "II", "III", "IV", "V"];

const FIRE_CAUSES = new Set(["fire", "fireTick", "lava", "magma", "campfire", "soulCampfire"]);
const EXPLOSION_CAUSES = new Set(["blockExplosion", "entityExplosion", "fireworks"]);
const IGNORED_CAUSES = new Set(["fall", "suffocation", "drowning", "flyIntoWall", "contact", "freezing", "starve", "override", "selfDestruct", "none"]);

let tick = 0;
/** Runtime state per carpet entity id (physics, timers). Persistent data lives in the entity's dynamic property. */
const live = new Map();
/**
 * Players whose Jump we turned off while they ride. Bedrock makes Space throw a rider off anything that isn't a
 * horse, boat or the like; with Jump off, Space stays put and the script still sees it held (to climb).
 * A dynamic property on the player remembers it, so Jump is always handed back, even after a crash or reload.
 */
const locked = new Set();
const JUMP_LOCK = "zacs_magic_carpet:jump_locked";
/** Highest point of each player's current fall, for Loyalty's catch. */
const fallPeak = new Map();
/** Last tick each player used a carpet item or whistle, so one click isn't handled twice. */
const lastUse = new Map();

// ------------------------------------------------------------------------------------------------ small helpers
const len3 = (v) => Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const yawOf = (v) => (Math.atan2(-v.x, v.z) * 180) / Math.PI;

function colorIndexOf(typeId) {
	const i = COLORS.findIndex((c) => typeId === `zacs_magic_carpet:magic_carpet_${c}`);
	return i;
}

function isCarpetItem(stack) {
	return !!stack && colorIndexOf(stack.typeId) >= 0;
}

function handItem(player) {
	try {
		return player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
	} catch {
		return undefined;
	}
}

function setHandItem(player, stack) {
	try {
		player.getComponent("minecraft:equippable")?.setEquipment(EquipmentSlot.Mainhand, stack);
	} catch {}
}

function vehicleOf(entity) {
	try {
		return entity.getComponent("minecraft:riding")?.entityRidingOn;
	} catch {
		return undefined;
	}
}

function ridersOf(carpet) {
	try {
		return carpet.getComponent("minecraft:rideable")?.getRiders() ?? [];
	} catch {
		return [];
	}
}

function isCreative(player) {
	try {
		return player.getGameMode() === GameMode.Creative;
	} catch {
		return false;
	}
}

function actionBar(player, text) {
	try {
		player.onScreenDisplay.setActionBar(text);
	} catch {}
}

function tell(player, text) {
	try {
		player.sendMessage(text);
	} catch {}
}

function sound(entity, id, pitch = 1, volume = 1) {
	try {
		entity.dimension.playSound(id, entity.location, { pitch, volume });
	} catch {}
}

function setPermission(player, category, allowed) {
	try {
		player.inputPermissions.setPermissionCategory(category, allowed);
	} catch {}
}

function lockJump(player, seated) {
	seated.add(player.id);
	if (locked.has(player.id)) return;
	locked.add(player.id);
	setPermission(player, InputPermissionCategory.Jump, false);
	try {
		player.setDynamicProperty(JUMP_LOCK, true);
	} catch {}
}

function unlockJump(player) {
	locked.delete(player.id);
	setPermission(player, InputPermissionCategory.Jump, true);
	try {
		player.setDynamicProperty(JUMP_LOCK, undefined);
	} catch {}
}

/** On joining or after a reload: give back anything an earlier session (or version 1.0.0) turned off. */
function restoreControls(player) {
	if (vehicleOf(player)?.typeId === CARPET) return;
	setPermission(player, InputPermissionCategory.Dismount, true);
	let wasLocked = false;
	try {
		wasLocked = player.getDynamicProperty(JUMP_LOCK) === true;
	} catch {}
	if (wasLocked || locked.has(player.id)) unlockJump(player);
}

function isAlive(player) {
	try {
		const health = player.getComponent("minecraft:health");
		return !health || health.currentValue > 0;
	} catch {
		return true;
	}
}

/** Distance from a point down to the first solid block (or liquid surface), or Infinity within maxDistance. */
function gapBelow(dimension, loc, maxDistance, liquids = true) {
	try {
		const hit = dimension.getBlockFromRay({ x: loc.x, y: loc.y + 0.05, z: loc.z }, { x: 0, y: -1, z: 0 }, {
			maxDistance: maxDistance + 0.05,
			includeLiquidBlocks: liquids,
			includePassableBlocks: false,
		});
		if (!hit) return Infinity;
		// A ray going down always hits a top face; if the game reports it as 0 (the spot above), it means 1.
		let top = hit.faceLocation.y;
		if (top <= 0.001) top = 1;
		return Math.max(0, loc.y - (hit.block.location.y + top));
	} catch {
		return Infinity;
	}
}

/** How far the carpet is above whatever is under it, checking its middle and four corners. */
function carpetGap(carpet, maxDistance = 3) {
	const l = carpet.location;
	let best = Infinity;
	for (const [dx, dz] of [[0, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
		best = Math.min(best, gapBelow(carpet.dimension, { x: l.x + dx, y: l.y, z: l.z + dz }, maxDistance));
		if (best === 0) break;
	}
	return best;
}

// ------------------------------------------------------------------------------------------------ carpet data
function defaultData() {
	return { damage: 0, ench: {}, owner: "", state: "RESTING" };
}

function loadData(carpet) {
	try {
		const raw = carpet.getDynamicProperty(DATA);
		if (typeof raw === "string") return { ...defaultData(), ...JSON.parse(raw) };
	} catch {}
	return defaultData();
}

function saveData(carpet, L) {
	try {
		carpet.setDynamicProperty(DATA, JSON.stringify(L.data));
	} catch {}
}

function getLive(carpet) {
	let L = live.get(carpet.id);
	if (!L) {
		const data = loadData(carpet);
		if (data.state === "PILOTED") data.state = "DRIFTING";
		L = {
			data,
			phys: new CarpetPhysics(),
			pilotId: undefined,
			lastLoc: undefined,
			lastV: undefined,
			kh: 1, // how much of the requested horizontal motion the game actually applies (measured)
			kv: 1,
			wearAcc: 0,
			crashCooldown: 0,
			hurtCooldown: {},
			chase: undefined,
			speedProp: -1,
			seen: tick,
			yaw: 0,
		};
		try {
			L.yaw = carpet.getRotation().y;
		} catch {}
		live.set(carpet.id, L);
	}
	L.seen = tick;
	return L;
}

function setState(carpet, L, state) {
	if (L.data.state !== state) {
		L.data.state = state;
		saveData(carpet, L);
	}
}

function level(L, id) {
	return L.data.ench[id] | 0;
}

function protectionFraction(L, kind) {
	let f = 0.1 * level(L, "protection");
	if (kind === "fire") f += 0.2 * level(L, "fire_protection");
	if (kind === "explosion") f += 0.2 * level(L, "blast_protection");
	if (kind === "projectile") f += 0.2 * level(L, "projectile_protection");
	return Math.min(0.8, f);
}

/** Wears the carpet down. Protection (for hits) and Unbreaking reduce it. It never breaks: it ends up worn out. */
function wear(carpet, L, points, kind) {
	let amount = points * (1 - protectionFraction(L, kind));
	amount = Math.floor(amount) + (Math.random() < amount - Math.floor(amount) ? 1 : 0);
	const unbreaking = level(L, "unbreaking");
	let applied = 0;
	for (let i = 0; i < amount; i++) if (Math.random() < 1 / (unbreaking + 1)) applied++;
	if (applied <= 0) return;
	const before = L.data.damage;
	L.data.damage = Math.min(WORN_OUT, before + applied);
	if (L.data.damage === before) return;
	saveData(carpet, L);
	if (before < WORN_OUT && L.data.damage >= WORN_OUT) {
		for (const rider of ridersOf(carpet)) {
			if (rider instanceof Player) tell(rider, "§cYour carpet is worn out and sinking. Repair it with Phantom Membrane on an anvil.");
		}
		sound(carpet, "random.break", 0.8);
	}
}

// ------------------------------------------------------------------------------------------------ items <-> carpets
function extraEnchantsOf(stack) {
	try {
		const raw = stack.getDynamicProperty(ITEM_ENCH);
		if (typeof raw === "string") return JSON.parse(raw);
	} catch {}
	return {};
}

function loreFor(ench) {
	const lines = [];
	for (const id of EXTRA_ENCHANTS) {
		const lvl = ench[id] | 0;
		if (lvl > 0) lines.push(`§7${ENCHANTS[id].name} ${ROMAN[lvl] ?? lvl}`);
	}
	return lines;
}

/** Reads durability and enchantments off a carpet item. */
function dataFromItem(stack) {
	const data = defaultData();
	try {
		const durability = stack.getComponent("minecraft:durability");
		if (durability) data.damage = clamp(durability.damage, 0, WORN_OUT);
	} catch {}
	try {
		for (const e of stack.getComponent("minecraft:enchantable")?.getEnchantments() ?? []) {
			const id = String(e.type.id).replace("minecraft:", "");
			if (REAL_ENCHANTS.includes(id)) data.ench[id] = Math.min(ENCHANTS[id].max, e.level);
		}
	} catch {}
	const extra = extraEnchantsOf(stack);
	for (const id of EXTRA_ENCHANTS) {
		const lvl = extra[id] | 0;
		if (lvl > 0) data.ench[id] = Math.min(ENCHANTS[id].max, lvl);
	}
	return data;
}

/** Builds the item a carpet turns back into, keeping its color, durability and enchantments. */
function itemFromCarpet(carpet, L) {
	let color = DEFAULT_COLOR;
	try {
		color = clamp(Number(carpet.getProperty("zacs_magic_carpet:color")) | 0, 0, 15);
	} catch {}
	const stack = new ItemStack(`zacs_magic_carpet:magic_carpet_${COLORS[color]}`, 1);
	try {
		const durability = stack.getComponent("minecraft:durability");
		if (durability) durability.damage = clamp(L.data.damage, 0, durability.maxDurability - 1);
	} catch {}
	const enchantable = stack.getComponent("minecraft:enchantable");
	for (const id of REAL_ENCHANTS) {
		const lvl = level(L, id);
		if (lvl > 0 && enchantable) {
			try {
				enchantable.addEnchantment({ type: new EnchantmentType(id), level: lvl });
			} catch {}
		}
	}
	const extra = {};
	for (const id of EXTRA_ENCHANTS) if (level(L, id) > 0) extra[id] = level(L, id);
	try {
		stack.setDynamicProperty(ITEM_ENCH, JSON.stringify(extra));
		stack.setLore(loreFor(extra));
	} catch {}
	return stack;
}

function givePlayer(player, stack) {
	let leftover = stack;
	try {
		leftover = player.getComponent("minecraft:inventory")?.container?.addItem(stack);
	} catch {}
	if (leftover) {
		try {
			player.dimension.spawnItem(leftover, player.location);
		} catch {}
	}
}

/** Puts a carpet down from the item in the player's hand. */
function placeCarpet(player, location, yaw, catchPlayer) {
	const stack = handItem(player);
	if (!isCarpetItem(stack)) return;
	const color = colorIndexOf(stack.typeId);
	const data = dataFromItem(stack);
	data.owner = player.id;
	data.state = catchPlayer ? "PILOTED" : "PARKED";
	let carpet;
	try {
		carpet = player.dimension.spawnEntity(CARPET, location);
	} catch (e) {
		actionBar(player, "§cThere's no room to put the carpet down here.");
		return;
	}
	try {
		carpet.setProperty("zacs_magic_carpet:color", color);
	} catch {}
	try {
		carpet.setRotation({ x: 0, y: yaw });
	} catch {}
	try {
		carpet.setDynamicProperty(DATA, JSON.stringify(data));
	} catch {}
	setHandItem(player, undefined);
	const L = getLive(carpet);
	L.data = data;
	L.yaw = yaw;
	sound(carpet, "dig.cloth", 1.2);
	if (catchPlayer) {
		catchRider(carpet, L, player);
	} else if (carpetGap(carpet, 0.2) <= 0.05) {
		setState(carpet, L, "RESTING");
	}
}

/** Called when a player right-clicks with a carpet item (on a block, or at nothing). */
function useCarpetItem(player, hit) {
	const yaw = player.getRotation().y;
	if (hit) {
		placeCarpet(player, hit, yaw, false);
		return;
	}
	// Not aiming at a block: water within reach?
	try {
		const water = player.getBlockFromViewDirection({ maxDistance: 6, includeLiquidBlocks: true, includePassableBlocks: false });
		if (water && water.block.isLiquid) {
			const b = water.block.location;
			placeCarpet(player, { x: b.x + 0.5, y: b.y + 0.9, z: b.z + 0.5 }, yaw, false);
			return;
		}
	} catch {}
	// Falling? The carpet unrolls under you and catches you.
	let vy = 0;
	try {
		vy = player.getVelocity().y;
	} catch {}
	if (!player.isOnGround && vy < -0.4 && !player.isGliding && !player.isFlying) {
		const l = player.location;
		placeCarpet(player, { x: l.x, y: l.y - 0.3, z: l.z }, yaw, true);
		return;
	}
	// Otherwise it hovers just in front of you.
	const view = player.getViewDirection();
	const flat = Math.hypot(view.x, view.z) > 1e-3 ? { x: view.x / Math.hypot(view.x, view.z), z: view.z / Math.hypot(view.x, view.z) } : { x: 0, z: 1 };
	const l = player.location;
	placeCarpet(player, { x: l.x + flat.x * 2.2, y: l.y + 0.1, z: l.z + flat.z * 2.2 }, yaw, false);
}

function pickUp(player, carpet) {
	if (!carpet.isValid) return;
	if (ridersOf(carpet).length > 0) {
		actionBar(player, "§eSomeone is riding that carpet.");
		return;
	}
	const L = getLive(carpet);
	givePlayer(player, itemFromCarpet(carpet, L));
	sound(carpet, "dig.cloth", 0.9);
	live.delete(carpet.id);
	try {
		carpet.remove();
	} catch {}
}

function breakToItem(carpet, L) {
	try {
		carpet.dimension.spawnItem(itemFromCarpet(carpet, L), carpet.location);
	} catch {}
	sound(carpet, "dig.cloth", 0.8);
	live.delete(carpet.id);
	try {
		carpet.remove();
	} catch {}
}

/** Right-clicking a placed carpet with an enchanted book adds the book's enchantments (Protections stack). */
function applyBook(player, carpet) {
	const book = handItem(player);
	if (!book || book.typeId !== "minecraft:enchanted_book" || !carpet.isValid) return;
	let enchantments = [];
	try {
		enchantments = book.getComponent("minecraft:enchantable")?.getEnchantments() ?? [];
	} catch {}
	const L = getLive(carpet);
	const added = [];
	let usable = false;
	for (const e of enchantments) {
		const id = String(e.type.id).replace("minecraft:", "");
		const info = ENCHANTS[id];
		if (!info) continue;
		usable = true;
		const current = level(L, id);
		const next = Math.min(info.max, current === e.level ? current + 1 : Math.max(current, e.level));
		if (next > current) {
			L.data.ench[id] = next;
			added.push(`${info.name} ${ROMAN[next] ?? next}`);
		}
	}
	if (added.length === 0) {
		actionBar(player, usable ? "§eYour carpet already has that." : "§eNothing on this book works on a carpet.");
		return;
	}
	saveData(carpet, L);
	if (!isCreative(player)) setHandItem(player, undefined);
	sound(carpet, "random.anvil_use", 1.1, 0.7);
	actionBar(player, "§bCarpet now has " + added.join(", "));
}

/** The carpet color a dye gives ("minecraft:light_blue_dye" -> index), or -1 if it isn't one. */
function dyeColorOf(stack) {
	const m = /^minecraft:([a-z_]+)_dye$/.exec(stack?.typeId ?? "");
	return m ? COLORS.indexOf(m[1]) : -1;
}

/** Using a dye on a placed carpet re-dyes it. Its durability and enchantments stay as they are. */
function applyDye(player, carpet, color) {
	if (!carpet.isValid) return;
	let current = DEFAULT_COLOR;
	try {
		current = Number(carpet.getProperty("zacs_magic_carpet:color")) | 0;
	} catch {}
	const name = COLORS[color].replace("_", " ");
	if (current === color) {
		actionBar(player, `§eThis carpet is already ${name}.`);
		return;
	}
	try {
		carpet.setProperty("zacs_magic_carpet:color", color);
	} catch {
		return;
	}
	if (!isCreative(player)) {
		const hand = handItem(player);
		if (hand && dyeColorOf(hand) === color) {
			if (hand.amount > 1) {
				hand.amount -= 1;
				setHandItem(player, hand);
			} else {
				setHandItem(player, undefined);
			}
		}
	}
	sound(carpet, "cauldron.dyearmor", 1.0);
	actionBar(player, `§bCarpet dyed ${name}.`);
}

// ------------------------------------------------------------------------------------------------ flying
function speedBar(bps, max) {
	const cells = 20;
	const filled = clamp(Math.round((bps / max) * cells), 0, cells);
	return "§b" + "|".repeat(filled) + "§8" + "|".repeat(cells - filled);
}

/**
 * The pilot got off with Shift (or /getoff): the carpet stops dead and parks under their feet, so getting off in
 * mid-air leaves you standing on it instead of falling.
 */
function parkUnder(carpet, L, player) {
	carpet.clearVelocity();
	L.phys.reset(L.phys.hx, 0, L.phys.hz);
	L.lastLoc = undefined;
	L.lastV = undefined;
	if (!player.isOnGround) {
		const p = player.location;
		const d = sub(p, carpet.location);
		if (Math.hypot(d.x, d.z) < 3 && Math.abs(d.y) < 3) {
			try {
				carpet.teleport({ x: p.x, y: p.y - 0.2075, z: p.z });
			} catch {}
		}
	}
	setState(carpet, L, carpetGap(carpet, 0.3) <= 0.1 ? "RESTING" : "PARKED");
	actionBar(player, "§7Carpet parked.");
}

function getOff(carpet, L, pilot) {
	try {
		carpet.getComponent("minecraft:rideable")?.ejectRider(pilot);
	} catch {}
	unlockJump(pilot);
	parkUnder(carpet, L, pilot);
}

/** Compares how far the carpet actually moved last tick with how far it was asked to, to spot collisions. */
function checkCollision(carpet, L, pilot) {
	const loc = carpet.location;
	const v = L.lastV;
	if (!L.lastLoc || !v) return;
	const d = sub(loc, L.lastLoc);
	if (len3(d) > 6) return; // teleported
	const h = Math.hypot(v.x, v.z);
	let hitH = false;
	let hitV = false;
	if (h > 0.12) {
		const along = (d.x * v.x + d.z * v.z) / h;
		const ratio = along / h;
		if (ratio < 0.4) hitH = true;
		else if (ratio < 1.6) L.kh = clamp(L.kh * (0.9 + 0.1 * ratio), 0.5, 1.1); // ratio = actual / requested
	}
	if (v.y < -0.4 && d.y > v.y * 0.4) hitV = true;
	else if (Math.abs(v.y) > 0.1) {
		const ratio = d.y / v.y;
		if (ratio > 0.6 && ratio < 1.6) L.kv = clamp(L.kv * (0.9 + 0.1 * ratio), 0.5, 1.1);
	}
	if (!hitH && !hitV) return;
	const speedBefore = Math.abs(L.phys.speed);
	if (L.phys.onCollision(hitH, hitV, v.y) && L.crashCooldown <= 0) {
		L.crashCooldown = 10;
		wear(carpet, L, 5 + speedBefore * 10, "crash");
		sound(carpet, "random.break", 1.4, 0.6);
		sound(carpet, "dig.cloth", 0.6);
		actionBar(pilot, "§cCrash!");
	}
}

function pilotTick(carpet, L, pilot) {
	if (L.data.state !== "PILOTED" || L.pilotId !== pilot.id) {
		const look = pilot.getViewDirection();
		L.phys.reset(look.x, 0, look.z);
		L.pilotId = pilot.id;
		L.lastLoc = undefined;
		L.chase = undefined;
		L.data.owner = pilot.id;
		setState(carpet, L, "PILOTED");
		saveData(carpet, L);
	}

	let mv = { x: 0, y: 0 };
	let jump = false;
	try {
		mv = pilot.inputInfo.getMovementVector();
		jump = pilot.inputInfo.getButtonState(InputButton.Jump) === ButtonState.Pressed;
	} catch {}

	checkCollision(carpet, L, pilot);
	if (L.crashCooldown > 0) L.crashCooldown--;

	const gap = carpetGap(carpet, 3);

	// Look to descend: the carpet follows your look up and down. Jump climbs straight up and holds you level.
	const keys = {
		forward: mv.y > 0.35,
		back: mv.y < -0.35,
		left: mv.x > 0.35,
		right: mv.x < -0.35,
		up: jump,
		down: false,
		stopping: false,
	};
	const frayed = L.data.damage >= WORN_OUT;
	L.phys.step(keys, pilot.getViewDirection(), frayed, gap > 0.05);

	const v = { x: L.phys.vx, y: L.phys.vy, z: L.phys.vz };
	try {
		carpet.clearVelocity();
		if (len3(v) > 1e-4) carpet.applyImpulse({ x: v.x / L.kh, y: v.y / L.kv, z: v.z / L.kh });
	} catch {}
	L.lastLoc = carpet.location;
	L.lastV = v;

	L.yaw = L.phys.headingYaw(L.yaw);
	try {
		carpet.setRotation({ x: 0, y: L.yaw });
	} catch {}

	// Wear: 1 point per second of flying, a third of that hovering. Nothing in creative.
	if (!isCreative(pilot)) {
		L.wearAcc += L.phys.velocityLength() > 0.05 ? 1 / 20 : 1 / 60;
		if (L.wearAcc >= 1) {
			L.wearAcc -= 1;
			wear(carpet, L, 1, "flight");
		}
	}

	const speedProp = Math.round(Math.min(2, Math.abs(L.phys.speed)) * 20) / 20;
	if (speedProp !== L.speedProp) {
		L.speedProp = speedProp;
		try {
			carpet.setProperty("zacs_magic_carpet:speed", speedProp);
		} catch {}
	}

	if (tick % 4 === 0) {
		const bps = Math.round(L.phys.velocityLength() * 20);
		const left = MAX_DURABILITY - L.data.damage;
		let text = `${speedBar(bps, MAX_SPEED * 20)} §f${bps} b/s   §7${left}/${MAX_DURABILITY}`;
		if (frayed) text = `§cWorn out! Repair with Phantom Membrane   §7${bps} b/s`;
		actionBar(pilot, text);
	}
}

// ------------------------------------------------------------------------------------------------ Loyalty
function catchHeightFor(loyalty) {
	return loyalty >= 3 ? Infinity : 20 * loyalty;
}

function callRangeFor(loyalty) {
	return 32 * loyalty;
}

function fallDistanceOf(player) {
	const peak = fallPeak.get(player.id);
	return peak === undefined ? 0 : Math.max(0, peak - player.location.y);
}

function isFreeFalling(player) {
	return !player.isOnGround && !player.isGliding && !player.isFlying && !player.isInWater && !vehicleOf(player);
}

function trackFalls() {
	for (const player of world.getAllPlayers()) {
		if (!isFreeFalling(player)) {
			fallPeak.delete(player.id);
			continue;
		}
		const y = player.location.y;
		const peak = fallPeak.get(player.id);
		if (peak === undefined || y > peak) fallPeak.set(player.id, y);
	}
}

function ownerOf(L) {
	if (!L.data.owner) return undefined;
	try {
		const e = world.getEntity(L.data.owner);
		return e instanceof Player && e.isValid ? e : undefined;
	} catch {
		return undefined;
	}
}

/** A parked carpet with Loyalty dives after its owner if they slip off and fall. */
function watchForFallingOwner(carpet, L) {
	const loyalty = level(L, "loyalty");
	if (loyalty <= 0 || tick % 2 !== 0) return;
	const player = ownerOf(L);
	if (!player || player.dimension.id !== carpet.dimension.id || !isFreeFalling(player)) return;
	const dx = player.location.x - carpet.location.x;
	const dz = player.location.z - carpet.location.z;
	const below = carpet.location.y - player.location.y;
	const nearby = dx * dx + dz * dz < 12 * 12 && below > 0 && below < 24;
	const fallen = fallDistanceOf(player);
	const ground = gapBelow(player.dimension, player.location, 400, true);
	if (nearby && fallen > 3 && ground > 5 && ground + fallen <= catchHeightFor(loyalty)) {
		L.chase = { id: player.id, ticks: 0, last: player.location };
		setState(carpet, L, "CATCHING");
	}
}

function catchRider(carpet, L, player) {
	let ok = false;
	try {
		ok = carpet.getComponent("minecraft:rideable")?.addRider(player) ?? false;
	} catch {}
	if (!ok) {
		setState(carpet, L, "DRIFTING");
		return;
	}
	fallPeak.delete(player.id);
	try {
		player.addEffect("slow_falling", 40, { amplifier: 0, showParticles: false });
	} catch {}
	const look = player.getViewDirection();
	L.phys.reset(look.x, 0, look.z);
	L.lastLoc = undefined;
	L.pilotId = player.id;
	L.data.owner = player.id;
	setState(carpet, L, "PILOTED");
	sound(carpet, "item.trident.return", 1.2);
	actionBar(player, "§bCaught you!");
}

function catchTick(carpet, L) {
	const chase = L.chase;
	let target;
	try {
		target = chase ? world.getEntity(chase.id) : undefined;
	} catch {}
	if (!(target instanceof Player) || !target.isValid || target.dimension.id !== carpet.dimension.id || !isFreeFalling(target) || ++chase.ticks > 300) {
		L.chase = undefined;
		setState(carpet, L, "DRIFTING");
		return;
	}
	const now = target.location;
	const motion = sub(now, chase.last);
	chase.last = now;
	const aim = add(add(now, scale(motion, 2)), { x: 0, y: -0.2, z: 0 });
	const delta = sub(aim, carpet.location);
	const distance = len3(delta);
	if (distance < 2.5) {
		try {
			carpet.teleport({ x: now.x, y: now.y - 0.2, z: now.z });
		} catch {}
		L.chase = undefined;
		catchRider(carpet, L, target);
		return;
	}
	const step = scale(delta, Math.min(distance, 4.5) / distance);
	try {
		carpet.teleport(add(carpet.location, step), { rotation: { x: 0, y: yawOf(step) } });
	} catch {}
}

function isBlocked(dimension, loc) {
	try {
		const block = dimension.getBlock(loc);
		return !!block && !block.isAir && !block.isLiquid;
	} catch {
		return false;
	}
}

function returnTick(carpet, L) {
	const chase = L.chase;
	let target;
	try {
		target = chase ? world.getEntity(chase.id) : undefined;
	} catch {}
	if (!(target instanceof Player) || !target.isValid || target.dimension.id !== carpet.dimension.id || vehicleOf(target) || ++chase.ticks > 600) {
		L.chase = undefined;
		setState(carpet, L, carpetGap(carpet, 0.3) <= 0.1 ? "RESTING" : "PARKED");
		return;
	}
	// Called while falling: catch instead.
	if (isFreeFalling(target) && fallDistanceOf(target) > 3) {
		L.chase = { id: target.id, ticks: 0, last: target.location };
		setState(carpet, L, "CATCHING");
		return;
	}
	const view = target.getViewDirection();
	let flat = { x: view.x, y: 0, z: view.z };
	const flen = Math.hypot(flat.x, flat.z);
	flat = flen < 1e-3 ? { x: 0, y: 0, z: 1 } : scale(flat, 1 / flen);
	const aim = add(add(target.location, scale(flat, 2.2)), { x: 0, y: 0.1, z: 0 });
	const delta = sub(aim, carpet.location);
	const distance = len3(delta);
	if (distance < 0.5) {
		let spot = aim;
		for (let i = 0; i < 6 && isBlocked(carpet.dimension, spot); i++) spot = add(spot, { x: 0, y: 0.5, z: 0 });
		try {
			carpet.teleport(spot, { rotation: { x: 0, y: target.getRotation().y } });
		} catch {}
		L.yaw = target.getRotation().y;
		L.chase = undefined;
		setState(carpet, L, "PARKED");
		sound(carpet, "chime.amethyst_block", 1.6);
		return;
	}
	const step = scale(delta, Math.min(distance, 1.4) / distance);
	try {
		carpet.teleport(add(carpet.location, step), { rotation: { x: 0, y: yawOf(step) } });
	} catch {}
}

/** A short two-note whistle (the note block flute, high), heard by players nearby. */
function whistle(player) {
	const play = (pitch) => {
		try {
			player.dimension.playSound("note.flute", player.location, { pitch, volume: 0.8 });
		} catch {}
	};
	play(1.9);
	system.runTimeout(() => play(2.0), 3);
}

/** The Carpet Whistle and /callcarpet: your nearest carpet with Loyalty flies to you. */
function callCarpet(player) {
	if (vehicleOf(player)) {
		actionBar(player, "§eYou're already riding.");
		return;
	}
	let best;
	let bestDistance = Infinity;
	let anyOwned = false;
	let anyLoyal = false;
	for (const carpet of player.dimension.getEntities({ type: CARPET })) {
		const L = getLive(carpet);
		if (L.data.owner !== player.id || ridersOf(carpet).length > 0) continue;
		anyOwned = true;
		const loyalty = level(L, "loyalty");
		if (loyalty <= 0) continue;
		anyLoyal = true;
		const d = len3(sub(carpet.location, player.location));
		if (d <= callRangeFor(loyalty) && d < bestDistance) {
			best = carpet;
			bestDistance = d;
		}
	}
	whistle(player);
	if (!best) {
		if (!anyOwned) actionBar(player, "§eNo carpet of yours is nearby.");
		else if (!anyLoyal) actionBar(player, "§eOnly a carpet with Loyalty comes when called.");
		else actionBar(player, "§eYour carpet is too far away to hear you.");
		return;
	}
	const L = getLive(best);
	L.chase = { id: player.id, ticks: 0, last: player.location };
	setState(best, L, "RETURNING");
	sound(best, "chime.amethyst_block", 1.2);
	actionBar(player, "§bYour carpet is on its way!");
}

// ------------------------------------------------------------------------------------------------ riderless carpets
function idleTick(carpet, L) {
	if (L.speedProp !== 0) {
		L.speedProp = 0;
		try {
			carpet.setProperty("zacs_magic_carpet:speed", 0);
		} catch {}
	}
	L.lastLoc = undefined;
	L.lastV = undefined;
	if (L.crashCooldown > 0) L.crashCooldown--;

	switch (L.data.state) {
		case "PILOTED": {
			// The pilot got off. Still here and alive: they pressed Shift, so park under them.
			// Otherwise (died, ender pearl, logged out) the carpet drifts down.
			let pilot;
			try {
				pilot = L.pilotId ? world.getEntity(L.pilotId) : undefined;
			} catch {}
			L.pilotId = undefined;
			if (pilot instanceof Player && pilot.isValid && isAlive(pilot) && pilot.dimension.id === carpet.dimension.id &&
					len3(sub(pilot.location, carpet.location)) < 5 && vehicleOf(pilot) === undefined) {
				parkUnder(carpet, L, pilot);
			} else {
				L.phys.reset(L.phys.hx, 0, L.phys.hz);
				carpet.clearVelocity();
				setState(carpet, L, carpetGap(carpet, 0.3) <= 0.1 ? "RESTING" : "DRIFTING");
			}
			break;
		}
		case "PARKED":
			carpet.clearVelocity();
			watchForFallingOwner(carpet, L);
			break;
		case "RESTING":
			carpet.clearVelocity();
			if (tick % 10 === 0 && carpetGap(carpet, 0.6) > 0.5) setState(carpet, L, "DRIFTING");
			else watchForFallingOwner(carpet, L);
			break;
		case "DRIFTING": {
			const inWater = carpet.isInWater;
			carpet.clearVelocity();
			try {
				carpet.applyImpulse({ x: 0, y: inWater ? 0.04 : -0.1 / L.kv, z: 0 });
			} catch {}
			if (!inWater && carpetGap(carpet, 0.2) <= 0.05) setState(carpet, L, "RESTING");
			break;
		}
		case "CATCHING":
			catchTick(carpet, L);
			break;
		case "RETURNING":
			returnTick(carpet, L);
			break;
		default:
			setState(carpet, L, "DRIFTING");
	}
}

// ------------------------------------------------------------------------------------------------ main loop
system.runInterval(() => {
	tick++;
	if (tick === 1) {
		for (const p of world.getAllPlayers()) restoreControls(p);
	}
	trackFalls();
	const seated = new Set();
	for (const dimId of ["overworld", "nether", "the_end"]) {
		let carpets = [];
		try {
			carpets = world.getDimension(dimId).getEntities({ type: CARPET });
		} catch {}
		for (const carpet of carpets) {
			try {
				const L = getLive(carpet);
				const riders = ridersOf(carpet);
				for (const r of riders) {
					fallPeak.delete(r.id);
					if (r instanceof Player) lockJump(r, seated);
				}
				const pilot = riders[0];
				if (pilot instanceof Player) pilotTick(carpet, L, pilot);
				else idleTick(carpet, L);
			} catch (e) {
				if (tick % 200 === 0) console.warn("[Magic Carpet] " + e);
			}
		}
	}
	// Give Jump back to anyone who isn't on a carpet any more.
	for (const id of [...locked]) {
		if (seated.has(id)) continue;
		locked.delete(id);
		try {
			const p = world.getEntity(id);
			if (p instanceof Player) unlockJump(p);
		} catch {}
	}
	if (tick % 200 === 0) {
		for (const [id, L] of live) if (tick - L.seen > 200) live.delete(id);
	}
}, 1);

// ------------------------------------------------------------------------------------------------ events
function firstUseThisTick(player) {
	const last = lastUse.get(player.id);
	if (last !== undefined && system.currentTick - last < 4) return false;
	lastUse.set(player.id, system.currentTick);
	return true;
}

const FACE_OFFSET = {
	Up: { x: 0, y: 1, z: 0 },
	Down: { x: 0, y: -1, z: 0 },
	North: { x: 0, y: 0, z: -1 },
	South: { x: 0, y: 0, z: 1 },
	East: { x: 1, y: 0, z: 0 },
	West: { x: -1, y: 0, z: 0 },
};

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
	const stack = event.itemStack;
	if (!stack) return;
	if (isCarpetItem(stack)) {
		event.cancel = true;
		if (!event.isFirstEvent || !firstUseThisTick(event.player)) return;
		const player = event.player;
		const b = event.block.location;
		const o = FACE_OFFSET[event.blockFace] ?? FACE_OFFSET.Up;
		const face = event.blockFace;
		const dimension = player.dimension;
		system.run(() => {
			let spot;
			if (face === "Up") {
				// Sit on the block's real top surface (full block, slab, snow...): measure it with a ray from above.
				const above = { x: b.x + 0.5, y: b.y + 1.6, z: b.z + 0.5 };
				const gap = gapBelow(dimension, above, 1.6, false);
				spot = { x: above.x, y: gap === Infinity ? b.y + 1 : above.y - gap, z: above.z };
			} else {
				spot = { x: b.x + o.x + 0.5, y: b.y + o.y, z: b.z + o.z + 0.5 };
			}
			useCarpetItem(player, spot);
		});
	} else if (stack.typeId === WHISTLE) {
		if (!event.isFirstEvent || !firstUseThisTick(event.player)) return;
		const player = event.player;
		system.run(() => callCarpet(player));
	}
});

world.beforeEvents.itemUse.subscribe((event) => {
	const stack = event.itemStack;
	const player = event.source;
	if (!(player instanceof Player)) return;
	if (isCarpetItem(stack)) {
		event.cancel = true;
		if (!firstUseThisTick(player)) return;
		system.run(() => useCarpetItem(player, undefined));
	} else if (stack.typeId === WHISTLE) {
		if (!firstUseThisTick(player)) return;
		system.run(() => callCarpet(player));
	}
});

world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
	const carpet = event.target;
	if (carpet.typeId !== CARPET) return;
	const player = event.player;
	const dye = dyeColorOf(event.itemStack);
	if (event.itemStack?.typeId === "minecraft:enchanted_book") {
		event.cancel = true;
		system.run(() => applyBook(player, carpet));
	} else if (dye >= 0) {
		event.cancel = true;
		system.run(() => applyDye(player, carpet, dye));
	} else if (player.isSneaking) {
		event.cancel = true;
		system.run(() => pickUp(player, carpet));
	}
});

world.afterEvents.entityHurt.subscribe((event) => {
	const carpet = event.hurtEntity;
	if (carpet.typeId !== CARPET || !carpet.isValid) return;
	try {
		carpet.getComponent("minecraft:health")?.resetToMaxValue();
	} catch {}
	const cause = String(event.damageSource.cause);
	if (IGNORED_CAUSES.has(cause)) return;
	const L = getLive(carpet);
	const attacker = event.damageSource.damagingEntity;

	// Punching it breaks it and drops it, like a boat (its riders can't do this by accident).
	if (attacker instanceof Player && cause === "entityAttack") {
		if (ridersOf(carpet).some((r) => r.id === attacker.id)) return;
		breakToItem(carpet, L);
		return;
	}

	const amount = event.damage;
	let kind = "other";
	let points = 2 * amount;
	if (FIRE_CAUSES.has(cause)) {
		kind = "fire";
		points = cause === "lava" ? 12 : Math.ceil(3 * amount);
	} else if (EXPLOSION_CAUSES.has(cause)) {
		kind = "explosion";
		points = Math.min(120, 2 * amount);
	} else if (cause === "projectile") {
		kind = "projectile";
		points = 4 + 2 * amount;
	}
	// Lava, fire and other repeating damage count at most twice a second.
	const repeating = kind === "fire" || cause === "magic" || cause === "wither";
	if (repeating) {
		const until = L.hurtCooldown[cause] ?? 0;
		if (system.currentTick < until) return;
		L.hurtCooldown[cause] = system.currentTick + 10;
	}
	wear(carpet, L, points, kind);
});

world.afterEvents.playerSpawn.subscribe((event) => {
	if (event.initialSpawn) restoreControls(event.player);
});

world.afterEvents.playerLeave.subscribe((event) => {
	locked.delete(event.playerId);
	fallPeak.delete(event.playerId);
	lastUse.delete(event.playerId);
});

system.beforeEvents.startup.subscribe((event) => {
	event.customCommandRegistry.registerCommand(
		{ name: "zacs_magic_carpet:callcarpet", description: "Call your Magic Carpet to you (it needs Loyalty)", permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false },
		(origin) => {
			const player = origin.sourceEntity;
			if (!(player instanceof Player)) return { status: CustomCommandStatus.Failure, message: "Only a player can call a carpet." };
			system.run(() => callCarpet(player));
			return { status: CustomCommandStatus.Success };
		},
	);
	event.customCommandRegistry.registerCommand(
		{ name: "zacs_magic_carpet:getoff", description: "Get off your Magic Carpet right away (it stays parked where it is)", permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false },
		(origin) => {
			const player = origin.sourceEntity;
			if (!(player instanceof Player)) return { status: CustomCommandStatus.Failure, message: "Only a player can get off a carpet." };
			system.run(() => {
				const carpet = vehicleOf(player);
				if (!carpet || carpet.typeId !== CARPET) {
					restoreControls(player);
					return;
				}
				getOff(carpet, getLive(carpet), player);
			});
			return { status: CustomCommandStatus.Success };
		},
	);
});
