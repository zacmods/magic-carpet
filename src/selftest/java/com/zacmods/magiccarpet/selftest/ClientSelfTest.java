package com.zacmods.magiccarpet.selftest;

import java.util.List;

import net.minecraft.client.CameraType;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.contents.TranslatableContents;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import net.minecraft.world.item.enchantment.Enchantments;
import net.minecraft.world.level.GameType;
import net.minecraft.world.phys.Vec3;

import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.common.NeoForge;

import com.zacmods.magiccarpet.MagicCarpet;
import com.zacmods.magiccarpet.entity.MagicCarpetEntity;

/** Joins a world, then rides, flies, gets off and calls a carpet with real key presses, with the game drawing it all. */
@Mod(value = "zacs_magic_carpet_selftest", dist = Dist.CLIENT)
public class ClientSelfTest {
	private static int ticks;
	private static Vec3 start;
	private static volatile MagicCarpetEntity serverCarpet;
	private static volatile boolean returned;

	public ClientSelfTest(IEventBus modBus) {
		NeoForge.EVENT_BUS.addListener((ClientTickEvent.Post event) -> tick(Minecraft.getInstance()));
	}

	private static void tick(Minecraft mc) {
		LocalPlayer player = mc.player;
		MinecraftServer server = mc.getSingleplayerServer();
		if (player == null || server == null || ticks < 0) {
			return;
		}

		try {
			step(mc, player, server, ++ticks);
		} catch (Throwable t) {
			ServerSelfTest.LOGGER.error("SELFTEST FAIL crashed", t);
			finish(mc);
		}
	}

	private static void finish(Minecraft mc) {
		ticks = -1;
		ServerSelfTest.LOGGER.info("SELFTEST CLIENT FINISHED");
		mc.stop();
	}

	private static void step(Minecraft mc, LocalPlayer player, MinecraftServer server, int t) {
		mc.options.keyUp.setDown(t > 80 && t <= 160);
		mc.options.keyShift.setDown(t > 180 && t <= 280);

		if (t == 20) {
			tooltipAndCreativeTab(mc, player);
		} else if (t == 40) {
			server.execute(() -> mount(server));
		} else if (t == 80) {
			ServerSelfTest.check("riding the carpet", player.getVehicle() instanceof MagicCarpetEntity);
			start = player.position();
		} else if (t == 150) {
			MagicCarpetEntity.crashReporter.accept(1.0);
		} else if (t == 160) {
			double flown = player.position().distanceTo(start);
			ServerSelfTest.check("W flies the carpet (" + Math.round(flown) + " blocks)", flown > 8.0);
			ServerSelfTest.check("flying wears it down", serverCarpet.getCarpetStack().getDamageValue() > 0);
			mc.options.setCameraType(CameraType.THIRD_PERSON_BACK);
		} else if (t == 190) {
			ServerSelfTest.check("tapping Shift mid-air doesn't drop you", player.getVehicle() instanceof MagicCarpetEntity);
		} else if (t == 280) {
			ServerSelfTest.check("holding Shift gets you off", player.getVehicle() == null);
			ServerSelfTest.check("the carpet parks and you stand on it", serverCarpet.getState() == MagicCarpetEntity.State.PARKED
					&& Math.abs(player.getY() - serverCarpet.getY()) < 1.0);
		} else if (t == 300) {
			for (KeyMapping key : mc.options.keyMappings) {
				if (key.getName().equals("key.zacs_magic_carpet.call_carpet")) {
					KeyMapping.click(key.getKey());
				}
			}
		} else if (t > 300 && t < 340) {
			returned |= serverCarpet.getState() == MagicCarpetEntity.State.RETURNING;
		} else if (t == 340) {
			ServerSelfTest.check("V calls the carpet", returned);
			finish(mc);
		}
	}

	private static void mount(MinecraftServer server) {
		ServerPlayer player = server.getPlayerList().getPlayers().get(0);
		ServerLevel level = server.overworld();
		player.setGameMode(GameType.SURVIVAL);

		ItemStack stack = new ItemStack(MagicCarpet.MAGIC_CARPET_ITEM.get());
		stack.enchant(level.registryAccess().lookupOrThrow(Registries.ENCHANTMENT).getOrThrow(Enchantments.LOYALTY), 3);

		MagicCarpetEntity carpet = new MagicCarpetEntity(MagicCarpet.MAGIC_CARPET_ENTITY.get(), level);
		carpet.setPos(player.getX(), player.getY() + 30.0, player.getZ());
		carpet.setCarpetStack(stack);
		carpet.setOwner(player.getUUID());
		level.addFreshEntity(carpet);
		serverCarpet = carpet;
		player.startRiding(carpet, true, true);
	}

	private static void tooltipAndCreativeTab(Minecraft mc, LocalPlayer player) {
		List<Component> lines = new ItemStack(MagicCarpet.MAGIC_CARPET_ITEM.get())
				.getTooltipLines(Item.TooltipContext.of(mc.level), player, TooltipFlag.NORMAL);
		ServerSelfTest.check("tooltip names the color", lines.stream().anyMatch(line -> line.getContents() instanceof TranslatableContents text
				&& text.getKey().equals("tooltip.zacs_magic_carpet.color")));

		CreativeModeTabs.tryRebuildTabContents(mc.level.enabledFeatures(), false, mc.level.registryAccess());
		long carpets = BuiltInRegistries.CREATIVE_MODE_TAB.getValueOrThrow(CreativeModeTabs.TOOLS_AND_UTILITIES).getDisplayItems().stream()
				.filter(stack -> stack.is(MagicCarpet.MAGIC_CARPET_ITEM.get())).count();
		ServerSelfTest.check("16 carpets in the creative tab (found " + carpets + ")", carpets == 16);
	}
}
