package com.zacmods.magiccarpet.selftest;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import net.minecraft.core.Holder;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.tags.ItemTags;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.component.DyedItemColor;
import net.minecraft.world.item.crafting.CraftingInput;
import net.minecraft.world.item.crafting.RecipeType;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.Enchantments;

import net.minecraftforge.event.server.ServerStartedEvent;

import com.zacmods.magiccarpet.MagicCarpet;
import com.zacmods.magiccarpet.entity.MagicCarpetEntity;

/**
 * Checks the carpet's server features as soon as a dedicated server has started, then stops the server. The anvil is
 * checked in {@link ClientSelfTest}, which has a real player to use it (Forge has no fake players).
 */
public final class ServerSelfTest {
	static final Logger LOGGER = LoggerFactory.getLogger("SELFTEST");

	private ServerSelfTest() {
	}

	static void register() {
		ServerStartedEvent.BUS.addListener(event -> {
			if (event.getServer().isDedicatedServer()) {
				run(event.getServer());
			}
		});
	}

	static void check(String what, boolean ok) {
		if (ok) {
			LOGGER.info("SELFTEST PASS {}", what);
		} else {
			LOGGER.error("SELFTEST FAIL {}", what);
		}
	}

	private static void run(MinecraftServer server) {
		try {
			ServerLevel level = server.overworld();

			long recipes = server.getRecipeManager().getRecipes().stream()
					.filter(r -> r.id().identifier().getNamespace().equals(MagicCarpet.MOD_ID)).count();
			// Before 26.1 re-dyeing goes through vanilla's armor-dye recipe, so the mod has one recipe fewer.
			check("all 16 recipes loaded (found " + recipes + ")", recipes == 16);
			dyeing(server, level);

			enchantingRules(level);
			entity(level);

			LOGGER.info("SELFTEST SERVER FINISHED");
		} catch (Throwable t) {
			LOGGER.error("SELFTEST FAIL crashed", t);
		} finally {
			server.halt(false);
		}
	}

	static Holder<Enchantment> enchantment(ServerLevel level, ResourceKey<Enchantment> key) {
		return level.registryAccess().lookupOrThrow(Registries.ENCHANTMENT).getOrThrow(key);
	}

	static ItemStack carpet() {
		return new ItemStack(MagicCarpet.MAGIC_CARPET_ITEM.get());
	}

	private static void dyeing(MinecraftServer server, ServerLevel level) {
		check("the carpet is dyeable", carpet().is(ItemTags.DYEABLE));
		CraftingInput input = CraftingInput.of(2, 1, List.of(carpet(), new ItemStack(Items.BLUE_DYE)));
		ItemStack dyed = server.getRecipeManager().getRecipeFor(RecipeType.CRAFTING, input, level)
				.map(recipe -> recipe.value().assemble(input, level.registryAccess())).orElse(ItemStack.EMPTY);
		int color = DyedItemColor.getOrDefault(dyed, MagicCarpet.DEFAULT_COLOR) & 0xFFFFFF;
		check("blue dye makes a blue carpet (got " + Integer.toHexString(color) + ")",
				dyed.is(MagicCarpet.MAGIC_CARPET_ITEM.get()) && color == 0x3C44AA);
	}

	private static void enchantingRules(ServerLevel level) {
		ItemStack carpet = carpet();
		check("enchanting table can roll Loyalty", carpet.canApplyAtEnchantingTable(enchantment(level, Enchantments.LOYALTY)));
		check("enchanting table can roll Protection", carpet.canApplyAtEnchantingTable(enchantment(level, Enchantments.PROTECTION)));
		check("enchanting table can roll Unbreaking", carpet.canApplyAtEnchantingTable(enchantment(level, Enchantments.UNBREAKING)));
		check("enchanting table can't roll Mending", !carpet.canApplyAtEnchantingTable(enchantment(level, Enchantments.MENDING)));
		check("enchanting table can't roll Sharpness", !carpet.canApplyAtEnchantingTable(enchantment(level, Enchantments.SHARPNESS)));
	}

	private static MagicCarpetEntity spawn(ServerLevel level, ItemStack stack) {
		MagicCarpetEntity carpet = new MagicCarpetEntity(MagicCarpet.MAGIC_CARPET_ENTITY.get(), level);
		carpet.setPos(0.5, 100.0, 0.5);
		carpet.setCarpetStack(stack);
		level.addFreshEntity(carpet);
		return carpet;
	}

	private static void entity(ServerLevel level) {
		level.getChunk(0, 0);

		MagicCarpetEntity plain = spawn(level, carpet());
		plain.hurtServer(level, level.damageSources().lava(), 4.0F);
		check("lava costs 12 durability (cost " + plain.getCarpetStack().getDamageValue() + ")", plain.getCarpetStack().getDamageValue() == 12);
		for (int i = 0; i < 5; i++) {
			plain.tick();
		}
		check("an empty carpet drifts down", plain.getState() == MagicCarpetEntity.State.DRIFTING && plain.getY() < 100.0);
		plain.discard();

		ItemStack tough = carpet();
		tough.enchant(enchantment(level, Enchantments.PROTECTION), 4);
		tough.enchant(enchantment(level, Enchantments.FIRE_PROTECTION), 4);
		MagicCarpetEntity protectedCarpet = spawn(level, tough);
		protectedCarpet.hurtServer(level, level.damageSources().lava(), 4.0F);
		check("Protections soak up 80%", protectedCarpet.getCarpetStack().getDamageValue() == 2);
		protectedCarpet.discard();
	}
}
