// Zac's Magic Carpet (Bedrock) checks: node bedrock/tests/test.mjs
//  1. The flight model (packs/BP/scripts/physics.js) flies exactly like the Java mod's CarpetPhysics,
//     apart from the deliberately faster turning. Needs a JDK (javac); skipped without one.
//  2. The packs are consistent: every item, recipe, texture, name and entity property they refer to exists.
//  3. The script loads against a mock of the game, registers its commands, and the whistle calls.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync, rmSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const packs = join(here, "..", "packs");
const repo = join(here, "..", "..");
let passed = 0;
async function test(name, fn) {
  const result = await fn();
  passed++;
  console.log(result === "skip" ? `skip - ${name}` : `ok - ${name}`);
}

// ------------------------------------------------------------------ 1. physics parity with Java

/** One scripted flight: [ticks, keys, look, frayed, airborne, collision?] segments. */
function flight() {
  const plan = [];
  const add = (ticks, keys, look, extra = {}) => plan.push({ ticks, keys, look, frayed: false, airborne: true, ...extra });
  const k = (s) => ({ forward: s.includes("W"), back: s.includes("S"), left: s.includes("A"), right: s.includes("D"), up: s.includes("U"), down: s.includes("J"), stopping: s.includes("X") });
  add(160, k("W"), [0, 0, 1]); // throttle up
  add(60, k("W"), [1, 0, 1]); // sharp 45-degree turn at speed
  add(80, k("W"), [0.3, -0.6, 1]); // dive
  add(80, k("W"), [0, 0.5, 1]); // climb
  add(60, k("WU"), [-1, -0.9, 0.2]); // climb straight up while looking down and around
  add(120, k(""), [0, 0, -1]); // coast and turn around
  add(40, k("S"), [0, 0, -1]); // brake
  add(60, k("S"), [0, 0, -1]); // drift backwards
  add(40, k("A"), [0, 0, 1]); // strafe left at low speed
  add(40, k("DJ"), [0, 0.2, 1]); // strafe right and go down
  add(100, k("W"), [0.2, 0.1, 1], { collideAt: 50 }); // a crash part way
  add(120, k("W"), [0, 0.3, 1], { frayed: true }); // worn out: slow and sinking
  add(30, k("W"), [0, 0, 1], { airborne: false }); // on the ground
  add(40, k("WX"), [0, 0, 1]); // holding Sneak to stop (Java's get-off)
  add(400, k("W"), [Math.sin(1), 0.05, Math.cos(1)]); // long cruise
  return plan;
}

const JAVA_TURN = { slow: 20.0, fast: 4.5, loss: 3.5 };

await test("the flight model matches the Java mod tick for tick (with Java's turn rates)", async () => {
  const javac = (() => {
    try {
      execFileSync("javac", ["-version"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();
  if (!javac) return "skip";
  const work = mkdtempSync(join(tmpdir(), "carpet-physics-"));
  try {
    // Java side
    const src = join(repo, "src/main/java/com/zacmods/magiccarpet/entity/CarpetPhysics.java");
    const pkgDir = join(work, "com/zacmods/magiccarpet/entity");
    mkdirSync(pkgDir, { recursive: true });
    copyFileSync(src, join(pkgDir, "CarpetPhysics.java"));
    const plan = flight();
    const javaPlan = plan.map((s) => `{${s.ticks},${s.keys.forward},${s.keys.back},${s.keys.left},${s.keys.right},${s.keys.up},${s.keys.down},${s.keys.stopping},${s.look.join(",")},${s.frayed},${s.airborne},${s.collideAt ?? -1}}`);
    writeFileSync(join(work, "Flight.java"), `
import com.zacmods.magiccarpet.entity.CarpetPhysics;
public class Flight {
  public static void main(String[] a) {
    Object[][] plan = {${javaPlan.map((p) => p.replace("{", "{(Object)")).join(",")}};
    CarpetPhysics c = new CarpetPhysics();
    c.reset(0, 0, 1);
    StringBuilder sb = new StringBuilder();
    for (Object[] s : plan) {
      int ticks = (Integer) s[0];
      for (int t = 0; t < ticks; t++) {
        c.step((Boolean) s[1], (Boolean) s[2], (Boolean) s[3], (Boolean) s[4], (Boolean) s[5], (Boolean) s[6], (Boolean) s[7],
          ((Number) s[8]).doubleValue(), ((Number) s[9]).doubleValue(), ((Number) s[10]).doubleValue(), (Boolean) s[11], (Boolean) s[12]);
        if (t == (Integer) s[13]) sb.append("crash ").append(c.onCollision(true, false, c.vy)).append('\\n');
        sb.append(c.speed).append(' ').append(c.hx).append(' ').append(c.hy).append(' ').append(c.hz).append(' ')
          .append(c.vx).append(' ').append(c.vy).append(' ').append(c.vz).append('\\n');
      }
    }
    System.out.print(sb);
  }
}`);
    execFileSync("javac", ["-d", work, join(pkgDir, "CarpetPhysics.java"), join(work, "Flight.java")], { stdio: "pipe" });
    const javaOut = execFileSync("java", ["-cp", work, "Flight"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n");

    // Bedrock side, with Java's turn constants put back for the comparison
    let js = readFileSync(join(packs, "BP/scripts/physics.js"), "utf8");
    js = js.replace(/const TURN_RATE_SLOW = .*;/, `const TURN_RATE_SLOW = (${JAVA_TURN.slow} * Math.PI) / 180;`)
      .replace(/const TURN_RATE_FAST = .*;/, `const TURN_RATE_FAST = (${JAVA_TURN.fast} * Math.PI) / 180;`)
      .replace(/const TURN_LOSS = .*;/, `const TURN_LOSS = ${JAVA_TURN.loss};`);
    writeFileSync(join(work, "physics.mjs"), js);
    const { CarpetPhysics } = await import(join(work, "physics.mjs"));
    const c = new CarpetPhysics();
    c.reset(0, 0, 1);
    const jsOut = [];
    for (const s of plan) {
      for (let t = 0; t < s.ticks; t++) {
        c.step(s.keys, { x: s.look[0], y: s.look[1], z: s.look[2] }, s.frayed, s.airborne);
        if (t === (s.collideAt ?? -1)) jsOut.push(`crash ${c.onCollision(true, false, c.vy)}`);
        jsOut.push([c.speed, c.hx, c.hy, c.hz, c.vx, c.vy, c.vz]);
      }
    }
    assert.equal(jsOut.length, javaOut.length);
    let worst = 0;
    for (let i = 0; i < jsOut.length; i++) {
      if (typeof jsOut[i] === "string") {
        assert.equal(jsOut[i], javaOut[i], `tick line ${i}`);
        continue;
      }
      const j = javaOut[i].split(" ").map(Number);
      jsOut[i].forEach((v, n) => { worst = Math.max(worst, Math.abs(v - j[n])); });
    }
    assert.ok(worst < 1e-9, `largest difference ${worst}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("the real Bedrock turning differs only in the three turn constants", () => {
  const js = readFileSync(join(packs, "BP/scripts/physics.js"), "utf8");
  assert.match(js, /const TURN_RATE_SLOW = \(40\.0 \* Math\.PI\) \/ 180;/);
  assert.match(js, /const TURN_RATE_FAST = \(12\.0 \* Math\.PI\) \/ 180;/);
  assert.match(js, /const TURN_LOSS = 1\.3;/);
});

// ------------------------------------------------------------------ 2. pack consistency

const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const files = (dir) => readdirSync(join(packs, dir)).map((f) => join(packs, dir, f));

await test("every pack file is valid JSON and uses the zacs_magic_carpet namespace", () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  for (const f of walk(packs)) {
    if (f.endsWith(".json")) json(f);
    if (/\.(json|js|lang)$/.test(f)) assert.ok(!readFileSync(f, "utf8").includes("magiccarpet"), `${f} still says magiccarpet`);
  }
});

await test("items, recipes, textures and names all line up", () => {
  const itemIds = new Set(files("BP/items").map((f) => json(f)["minecraft:item"].description.identifier));
  assert.equal(itemIds.size, 17, "16 carpets and the whistle");
  const textures = json(join(packs, "RP/textures/item_texture.json")).texture_data;
  const lang = readFileSync(join(packs, "RP/texts/en_US.lang"), "utf8");
  for (const f of files("BP/items")) {
    const c = json(f)["minecraft:item"].components;
    const icon = c["minecraft:icon"].textures.default;
    assert.ok(textures[icon], `${f}: no texture ${icon}`);
    assert.ok(existsSync(join(packs, "RP", `${textures[icon].textures}.png`)), `${icon}: missing png`);
    assert.ok(lang.includes(`${c["minecraft:display_name"].value}=`), `${f}: no name`);
  }
  for (const f of files("BP/recipes")) {
    const r = json(f);
    const body = r["minecraft:recipe_shaped"] ?? r["minecraft:recipe_shapeless"];
    assert.ok(itemIds.has(body.result.item), `${f}: result ${body.result.item}`);
    for (const k of Object.values(body.key ?? {})) if (k.item.startsWith("zacs_magic_carpet:")) assert.ok(itemIds.has(k.item));
  }
  const whistle = json(join(packs, "BP/recipes/carpet_whistle.json"))["minecraft:recipe_shaped"];
  assert.deepEqual(whistle.pattern, ["NNN"]);
  assert.equal(whistle.key.N.item, "minecraft:iron_nugget");
});

await test("the carpet entity's properties match between the packs and the script", () => {
  const props = Object.keys(json(join(packs, "BP/entities/magic_carpet.json"))["minecraft:entity"].description.properties);
  const script = readFileSync(join(packs, "BP/scripts/main.js"), "utf8");
  const rp = ["RP/entity/magic_carpet.entity.json", "RP/render_controllers/magic_carpet.render_controllers.json", "RP/animations/magic_carpet.animation.json"]
    .map((f) => readFileSync(join(packs, f), "utf8")).join("\n");
  for (const used of new Set([...script.matchAll(/"(zacs_magic_carpet:[a-z_]+)"/g)].map((m) => m[1]).filter((p) => ["color", "speed"].some((s) => p.endsWith(`:${s}`))))) {
    assert.ok(props.includes(used), `script uses ${used}`);
  }
  for (const used of new Set([...rp.matchAll(/property\('([^']+)'\)/g)].map((m) => m[1]))) assert.ok(props.includes(used), `resource pack uses ${used}`);
  assert.ok(rp.includes('"zacs_magic_carpet:magic_carpet"'));
});

await test("the manifests point at each other and at the current script API", () => {
  const bp = json(join(packs, "BP/manifest.json"));
  const rp = json(join(packs, "RP/manifest.json"));
  assert.equal(bp.header.name, "Zac's Magic Carpet");
  assert.ok(bp.dependencies.some((d) => d.uuid === rp.header.uuid && JSON.stringify(d.version) === JSON.stringify(rp.header.version)));
  assert.ok(bp.dependencies.some((d) => d.module_name === "@minecraft/server" && d.version === "2.11.0"));
  assert.deepEqual(bp.header.min_engine_version, [1, 26, 60]);
});

// ------------------------------------------------------------------ 3. the script runs

await test("the script loads, registers /callcarpet and /getoff, the whistle whistles, and dye re-dyes a placed carpet", async () => {
  const work = mkdtempSync(join(tmpdir(), "carpet-script-"));
  try {
    const mock = await import(new URL("./mock-server.js", import.meta.url).href);
    for (const f of ["main.js", "physics.js"]) {
      writeFileSync(join(work, f), readFileSync(join(packs, "BP/scripts", f), "utf8")
        .replace('"@minecraft/server"', JSON.stringify(new URL("./mock-server.js", import.meta.url).href)));
    }
    await import(join(work, "main.js"));
    mock.startup();
    assert.deepEqual(Object.keys(mock.registry.commands).sort(), ["zacs_magic_carpet:callcarpet", "zacs_magic_carpet:getoff"]);
    const player = new mock.Player("Zac");
    const event = { itemStack: { typeId: "zacs_magic_carpet:carpet_whistle" }, source: player, cancel: false };
    mock.world.beforeEvents.itemUse.fire(event);
    mock.step(6);
    assert.deepEqual(mock.sounds.map((s) => s.id), ["note.flute", "note.flute"]);
    assert.ok(player.actionBar.at(-1).includes("No carpet of yours is nearby"));

    // Re-dyeing: use a dye on a placed carpet
    const carpet = new mock.Carpet(14); // red
    const use = (stack) => {
      player.hand = stack;
      const e = { target: carpet, player, itemStack: stack, cancel: false };
      mock.world.beforeEvents.playerInteractWithEntity.fire(e);
      mock.step(1);
      return e.cancel;
    };
    assert.equal(use(new mock.ItemStack("minecraft:light_blue_dye", 3)), true);
    assert.equal(carpet.getProperty("zacs_magic_carpet:color"), 3, "light blue");
    assert.equal(player.hand.amount, 2, "one dye used");
    assert.ok(player.actionBar.at(-1).includes("dyed light blue"));
    use(player.hand);
    assert.equal(player.hand.amount, 2, "already that color: no dye used");
    assert.ok(player.actionBar.at(-1).includes("already light blue"));
    use(new mock.ItemStack("minecraft:black_dye", 1));
    assert.equal(carpet.getProperty("zacs_magic_carpet:color"), 15);
    assert.equal(player.hand, undefined, "the last dye is used up");
    player.mode = mock.GameMode.Creative;
    use(new mock.ItemStack("minecraft:lime_dye", 1));
    assert.equal(carpet.getProperty("zacs_magic_carpet:color"), 5);
    assert.equal(player.hand.amount, 1, "creative keeps the dye");
    assert.equal(use(new mock.ItemStack("minecraft:lapis_lazuli", 1)), false, "only real dyes count");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("the carpet model maps its texture like the Java model (box UV per strip), so the gold trim shows", () => {
  const url = new URL("../packs/RP/models/entity/magic_carpet.geo.json", import.meta.url);
  const geo = JSON.parse(readFileSync(url, "utf8"))["minecraft:geometry"][0];
  const strips = geo.bones.filter((b) => b.name.startsWith("segment_"));
  assert.equal(strips.length, 8);
  for (const b of strips) {
    const i = Number(b.name.split("_")[1]);
    assert.deepEqual(b.cubes[0].uv, [0, i * 5], `${b.name}: Java texOffs(0, i * (SEGMENT_LENGTH + 1))`);
    for (const c of b.cubes) assert.ok(Array.isArray(c.uv), `${b.name}: box UV only`);
  }
});

console.log(`\n${passed} checks done`);
