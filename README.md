# Zac's Magic Carpet

A Fabric mod for **Minecraft 26.3**: a craftable flying carpet with happy-ghast controls and elytra speed.

## Controls (while riding)

| Key | What it does |
|---|---|
| **W** | Throttle. Hold to build speed, from a crawl to 30 blocks/s over about 6 seconds |
| *(let go of W)* | Coast. You keep flying and slowly lose speed (about half every 8 seconds) |
| **S** | Brake. Stops you from top speed in about 1¼ seconds; keep holding to drift backwards |
| **Mouse** | Steer. The carpet turns toward where you look; hard turns cost speed, smooth curves don't |
| **Space** | Fly straight up |
| **Ctrl** (your Sprint key) | Fly straight down. Works even if Sprint is set to Toggle |
| **Space + Ctrl together** | Hold your current height exactly |
| **A / D** | Slide sideways (only when going slowly, handy for building) |
| **Shift** | Get off. On or near the ground it's instant; **in the air you must hold it for 1 second**, and the carpet glides to a stop while you hold it |
| **V** | Call your carpet (needs Loyalty) |

While Space or Ctrl is held, they take over your height: the carpet flies level wherever you look, so you can look down at the ground without diving. Let go and it follows your look up and down again.

Diving makes you faster (up to 38 blocks/s) and climbing slows you down. The bar at the bottom of the screen shows your speed.

In first person, the part of the carpet you're looking through fades, so you can see the ground below. Looking ahead, it stays solid.

## Using it

- **Place it:** right-click the ground or water with the carpet, then right-click the carpet to ride. Two players can ride, like a boat.
- **Emergency carpet:** right-click it while falling and it unrolls under you and catches you.
- **Pick it up:** sneak and right-click it, or break it like a boat. It keeps its color, durability and enchantments either way.
- **Parking:** hold Shift for a second mid-air and the carpet stays where you left it. You can stand on it to build and right-click it to climb back on.
- If you leave it any other way (dying, an ender pearl, logging out), it drifts slowly down to the ground.

## Durability

- **1250 durability**, about 20 minutes of flying (1 point per second). Hovering in place wears it out 3× slower.
- Crashing into something costs 5 points at low speed, up to 20 at top speed.
- Fire, lava, explosions, arrows and the like wear the carpet down too. They never break it or knock you off.
- Punching it still breaks it and drops it as an item, like a boat.
- It never breaks. At its last point it's **worn out**: it slowly sinks to the ground and can't climb until repaired.
- **Repair** on an anvil with **Phantom Membrane** (each restores 25%), or combine two carpets.

## Enchantments

- **Enchanting table** can roll Unbreaking, Loyalty or one of the Protections (like armor, the table only gives one Protection at a time; add the others with books).
- **Unbreaking**: enchanting table or book on an anvil.
- **Protection, Fire Protection, Blast Protection, Projectile Protection**: enchanting table or books on an anvil. Unlike on armor, **all four can go on the same carpet**.
  - Protection takes 10% per level off every kind of hit (crashes, fire, explosions, arrows).
  - Fire, Blast and Projectile Protection each take 20% per level off their own kind of hit.
  - They add up, to a maximum of 80% off.
- **Mending**: book on an anvil. Like tools, it mends while the carpet is held in your hand or offhand.
- **Loyalty**: enchanting table or book on an anvil. The carpet:
  - **Catches you** if you slip off a parked carpet or fall off. Loyalty I catches falls of up to 20 blocks, II up to 40, and III any height.
  - **Comes when called** (V key) from 32 / 64 / 96 blocks. It has to be in a loaded part of the world.

Nothing else goes on a carpet. Even a creative-mode anvil won't add other enchantments, and a carpet that already has some (from before this version) loses them the next time it's placed down.

## Recipe

```
Phantom Membrane   Carpet        Phantom Membrane
Ghast Tear         Dried Ghast   Ghast Tear
Phantom Membrane   String        Phantom Membrane
```

The recipe shows up in the recipe book as soon as you pick up a Phantom Membrane, Ghast Tear or Dried Ghast.

The carpet you use sets the color (any of the 16). You can re-dye it later by crafting it with dye, like leather armor.

## Bedrock Edition

The `bedrock/` folder holds the Bedrock add-on (`Zacs-Magic-Carpet.mcaddon`, Bedrock 26.60+, no experiments). GitHub tests and builds it on every push: download **zacs-magic-carpet-mcaddon** from the run's *Artifacts*. To build it yourself: `python3 bedrock/build_packs.py build/bedrock`. Store text: `bedrock/CURSEFORGE.md`.

| Path | What it is |
|---|---|
| `bedrock/packs/BP`, `bedrock/packs/RP` | The behavior and resource packs (edit these directly) |
| `bedrock/packs/BP/scripts/physics.js` | The flight model, ported from `CarpetPhysics.java` |
| `bedrock/packs/BP/scripts/main.js` | Riding, durability, enchantments, Loyalty, the whistle, re-dyeing, commands |
| `bedrock/build_packs.py` | Checks the JSON files and zips both packs into the .mcaddon |
| `bedrock/tests/` | 7 checks: the flight model against the Java class tick by tick (needs a JDK), pack consistency, and the script against a mock of the game |

If you change the flight in `CarpetPhysics.java`, change `physics.js` the same way (the test will tell you if they drift apart). Bedrock deliberately turns faster (40/12 degrees a tick, turn loss 1.3) so the carpet keeps up with the camera.

Differences from Java: going down is done by looking down; the **Carpet Whistle** (three iron nuggets in a row) or `/zacs_magic_carpet:callcarpet` replaces the V key; Sneak parks the carpet at once; Loyalty and the Protections go on by using the book on the placed carpet; and each color is its own item, re-dyed by using a dye on the placed carpet.

## Building the .jar (GitHub, free)

1. Create a new repository on GitHub (e.g. `zacs-magic-carpet`).
2. **Upload files** → drag in **everything inside this folder**: `.github`, `gradle`, `src`, `build.gradle`, `gradle.properties`, `settings.gradle`, `gradlew`, `gradlew.bat`, `LICENSE`, `README.md`. Commit.
3. Check that the repository shows `.github`, `src/main/resources` and `src/client`. If one is missing, upload that folder again. The build stops with a message naming any missing file.
4. **Actions** tab → wait for the green check (3–5 min) → open the run → download **zacs-magic-carpet-jar** under Artifacts.
5. **Unzip** the download. Put the **`.jar` inside it** (`zacs-magic-carpet-1.0.0+26.3.jar`) straight into your instance's `mods` folder, not in a subfolder.

Fabric API is required. Anyone joining your world (including through e4mc) needs the mod too.

On a dedicated server, set `allow-flight=true` in `server.properties` so players standing on a parked carpet don't get kicked for "flying".
