# Zac's Magic Carpet (Bedrock)

**A craftable flying carpet with happy-ghast controls and elytra speed.** Coast, dive, park in mid-air, and enchant it with Loyalty so it catches you when you fall.

## Controls (while riding)

| Control | What it does |
|---|---|
| **W** | Throttle. Hold to build speed, from a crawl up to 30 blocks/s over about 6 seconds |
| *(let go of W)* | Coast. You keep flying and slowly lose speed |
| **S** | Brake. Stops you from top speed in about 1¼ seconds; keep holding to drift backwards |
| **Look around** | Steer. The carpet turns toward where you look, up and down too: look down and hold W to go down. Sharp turns cost speed, smooth curves don't |
| **Jump** | Climb straight up. While held, the carpet flies level wherever you look |
| **A / D** | Slide sideways (only when going slowly, handy for building) |
| **Sneak** | Get off. In the air the carpet stops dead and stays parked under your feet, so you're left standing on it (build from it, and use it to get back on) |

Diving makes you faster (up to 38 blocks/s) and climbing slows you down. The action bar shows your speed and durability. In first person the carpet fades when you look well down, so you can see the ground.

## Using it

- **Place it:** use the carpet on the ground or on water. Use the placed carpet to ride; two players can ride.
- **Aim at nothing** and it unrolls in front of you, hovering.
- **Emergency carpet:** use it while falling and it unrolls under you and catches you.
- **Pick it up:** sneak and use it, or punch it like a boat. It keeps its color, durability and enchantments either way.
- **Re-dye it:** use any dye on a placed carpet. It keeps its durability and enchantments.
- If you leave it any other way (dying, an ender pearl, logging out), it drifts down to the ground.

## Durability

- **1250 durability**, about 20 minutes of flying. Hovering in place wears it 3× slower. No wear in Creative.
- Crashing into something costs 5 points at low speed, up to 20 at top speed.
- Fire, lava, explosions and arrows wear it down too. They never break it or knock you off.
- It never breaks. At its last point it's **worn out**: it slowly sinks and can't climb until repaired.
- **Repair** on an anvil with **Phantom Membrane** (each restores 25%), or combine two carpets of the same color.

## Enchantments

- **Unbreaking** and **Mending**: enchanted books on an anvil, like any tool. Mending works while you hold it.
- **Loyalty** and the **Protections**: place the carpet, then use the enchanted book on it. The book is used up, and the enchantment shows on the item's tooltip when you pick the carpet up. (Unbreaking and Mending books work this way too.) Two books of the same level go up a level, like an anvil.
- **Protection, Fire Protection, Blast Protection, Projectile Protection: all four can go on one carpet.**
  - Protection takes 10% per level off every kind of hit (crashes, fire, explosions, arrows).
  - Fire, Blast and Projectile Protection each take 20% per level off their own kind of hit.
  - They add up, to a maximum of 80% off.
- **Loyalty (I–III):**
  - **Catches you** if you slip off a parked carpet or fall past it: Loyalty I catches falls of up to 20 blocks, II up to 40, III any height.
  - **Comes when called** from 32 / 64 / 96 blocks: blow a **Carpet Whistle**, or type `/zacs_magic_carpet:callcarpet`. It has to be in a loaded part of the world, in the same dimension.
  - "Your" carpet is the one you placed or flew last.

## Recipes (crafting table)

**Magic Carpet** (the carpet you use sets the color, any of the 16):
```
Phantom Membrane   Carpet        Phantom Membrane
Ghast Tear         Dried Ghast   Ghast Tear
Phantom Membrane   String        Phantom Membrane
```

**Carpet Whistle:** three Iron Nuggets in a row.

## Commands (no cheats needed)

| Command | What it does |
|---|---|
| `/zacs_magic_carpet:callcarpet` | Call your carpet (needs Loyalty), same as the whistle |
| `/zacs_magic_carpet:getoff` | Get off at once, leaving the carpet parked (a backup in case Sneak ever doesn't work) |

## Requirements

- Minecraft Bedrock **26.60** or newer. No experimental toggles needed.
- Turn on **both** the behavior pack and the resource pack (importing the .mcaddon adds both).

## Differences from the Java version

- Bedrock has no extra keys for add-ons, so going down is done by looking down, and calling the carpet uses the whistle (or the command) instead of the V key.
- Bedrock doesn't let add-ons see Sneak while you're riding, so getting off can't be a 1-second hold. The carpet parks under you the moment you press it.
- The carpet turns faster than on Java, so it keeps up with your camera.
- The enchanting table and anvils can't put Loyalty or Protection on an add-on item, so those go on by using the book on the placed carpet.
- Each color is its own item; re-dye by using a dye on the placed carpet.

By ZacMods. Also available for Java Edition (Fabric) on CurseForge.
