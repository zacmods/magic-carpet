package com.zacmods.magiccarpet.client;

import org.lwjgl.glfw.GLFW;

import com.mojang.blaze3d.platform.InputConstants;

import net.minecraft.ChatFormatting;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.network.protocol.common.ServerboundCustomPayloadPacket;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.client.Options;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;
import java.util.List;

import net.minecraft.network.chat.contents.TranslatableContents;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.item.component.DyedItemColor;

import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.client.event.EntityRenderersEvent;
import net.neoforged.neoforge.client.event.RegisterKeyMappingsEvent;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.player.ItemTooltipEvent;

import com.zacmods.magiccarpet.MagicCarpet;
import com.zacmods.magiccarpet.entity.MagicCarpetEntity;
import com.zacmods.magiccarpet.net.CallCarpetPayload;
import com.zacmods.magiccarpet.net.CarpetCrashPayload;

@Mod(value = MagicCarpet.MOD_ID, dist = Dist.CLIENT)
public class MagicCarpetClient {
	private static final int SPEED_BARS = 20;

	private static KeyMapping callKey;
	private static MagicCarpetEntity soundCarpet;
	private static int shiftHeldTicks;

	public MagicCarpetClient(IEventBus modBus) {
		modBus.addListener(MagicCarpetClient::registerLayers);
		modBus.addListener(MagicCarpetClient::registerRenderer);
		modBus.addListener(MagicCarpetClient::registerKeys);

		MagicCarpetEntity.crashReporter = speed -> {
			if (Minecraft.getInstance().getConnection() != null) {
				sendToServer(new CarpetCrashPayload((float) speed));
			}
		};

		NeoForge.EVENT_BUS.addListener(MagicCarpetClient::colorTooltip);
		NeoForge.EVENT_BUS.addListener((ClientTickEvent.Pre event) -> feedInput(Minecraft.getInstance()));
		NeoForge.EVENT_BUS.addListener((ClientTickEvent.Post event) -> afterTick(Minecraft.getInstance()));
	}

	private static void registerLayers(EntityRenderersEvent.RegisterLayerDefinitions event) {
		event.registerLayerDefinition(MagicCarpetModel.LAYER, MagicCarpetModel::createLayer);
	}

	private static void registerRenderer(EntityRenderersEvent.RegisterRenderers event) {
		event.registerEntityRenderer(MagicCarpet.MAGIC_CARPET_ENTITY.get(), MagicCarpetRenderer::new);
	}

	private static void registerKeys(RegisterKeyMappingsEvent event) {
		// Before 1.21.9 a key category is just its translation key (already in the language file).
		String category = "key.category.zacs_magic_carpet.magic_carpet";
		// New name so the new default (R) applies even if V was already saved in your controls.
		// V is Chocolate Box's Crawl key, and C is vanilla's Save Toolbar.
		callKey = new KeyMapping("key.zacs_magic_carpet.call",
				InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_R, category);
		event.register(callKey);
	}

	/** Replace Minecraft's "Dyed" / "Color: #B02E26" line with the color's name, e.g. "Color: Red". */
	private static void colorTooltip(ItemTooltipEvent event) {
		ItemStack stack = event.getItemStack();
		List<Component> lines = event.getToolTip();
		if (!stack.is(MagicCarpet.MAGIC_CARPET_ITEM.get())) {
			return;
		}

		int index = -1;
		for (int i = 0; i < lines.size(); i++) {
			if (lines.get(i).getContents() instanceof TranslatableContents translatable
					&& ("item.color".equals(translatable.getKey()) || "item.dyed".equals(translatable.getKey()))) {
				index = i;
				break;
			}
		}

		lines.removeIf(line -> line.getContents() instanceof TranslatableContents translatable
				&& ("item.color".equals(translatable.getKey()) || "item.dyed".equals(translatable.getKey())));

		int rgb = DyedItemColor.getOrDefault(stack, MagicCarpet.DEFAULT_COLOR) & 0xFFFFFF;
		Component name = Component.translatable("color.minecraft." + MagicCarpet.closestColorName(rgb));
		Component line = MagicCarpet.isExactDyeColor(rgb)
				? Component.translatable("tooltip.zacs_magic_carpet.color", name).withStyle(ChatFormatting.GRAY)
				: Component.translatable("tooltip.zacs_magic_carpet.color_mixed", name).withStyle(ChatFormatting.GRAY);

		if (index < 0 || index > lines.size()) {
			index = Math.min(1, lines.size());
		}

		lines.add(index, line);
	}

	/** Hand the movement keys to the carpet before the world ticks, so it flies with this tick's input. */
	private static void feedInput(Minecraft client) {
		LocalPlayer player = client.player;
		if (player == null || !(player.getVehicle() instanceof MagicCarpetEntity carpet) || carpet.getControllingPassenger() != player) {
			return;
		}

		boolean typing = client.screen != null;
		Options o = client.options;
		carpet.setPilotInput(
				!typing && o.keyUp.isDown(),
				!typing && o.keyDown.isDown(),
				!typing && o.keyLeft.isDown(),
				!typing && o.keyRight.isDown(),
				!typing && o.keyJump.isDown(),
				!typing && isHeld(o.keySprint),
				!typing && o.keyShift.isDown());
	}

	/** Sprint may be set to "Toggle"; descending should still only happen while the key is physically held. */
	private static boolean isHeld(KeyMapping mapping) {
		InputConstants.Key key = mapping.getKey();
		if (key.getType() == InputConstants.Type.KEYSYM) {
			return InputConstants.isKeyDown(Minecraft.getInstance().getWindow().getWindow(), key.getValue());
		}

		return mapping.isDown();
	}

	/**
	 * NeoForge for 1.21.6 has no ClientPacketDistributor (it arrived in 1.21.7), so the payload goes out as the vanilla
	 * packet, which is what ClientPacketDistributor does anyway. This works on 1.21.6, 1.21.7 and 1.21.8.
	 */
	private static void sendToServer(CustomPacketPayload payload) {
		Minecraft.getInstance().getConnection().send(new ServerboundCustomPayloadPacket(payload));
	}

	private static void afterTick(Minecraft client) {
		LocalPlayer player = client.player;

		while (callKey.consumeClick()) {
			if (player != null && client.getConnection() != null) {
				sendToServer(CallCarpetPayload.INSTANCE);
			}
		}

		if (player == null || !(player.getVehicle() instanceof MagicCarpetEntity carpet)) {
			soundCarpet = null;
			shiftHeldTicks = 0;
			if (player != null && !player.isPassenger()) {
				keepOnTopOfCarpets(player);
			}

			return;
		}

		if (soundCarpet != carpet && carpet.getControllingPassenger() == player) {
			soundCarpet = carpet;
			client.getSoundManager().play(new WindSound(carpet));
		}

		shiftHeldTicks = client.options.keyShift.isDown() ? shiftHeldTicks + 1 : 0;
		player.displayClientMessage(hud(carpet, player), true);
	}

	/**
	 * Carpets are a floor you can't sink into from above. Minecraft ignores anything you already overlap, so if your
	 * feet ever end up a hair inside a carpet (getting off at speed, holding keys while getting off, or the carpet's
	 * position being corrected under you), you'd drop straight through. If you're falling and your feet are just
	 * inside a carpet's top, this puts you back on top of it.
	 */
	private static void keepOnTopOfCarpets(LocalPlayer player) {
		if (player.getAbilities().flying || player.isFallFlying() || player.getDeltaMovement().y > 0.0) {
			return;
		}

		AABB feet = player.getBoundingBox();
		for (MagicCarpetEntity carpet : player.level().getEntitiesOfClass(MagicCarpetEntity.class, feet.inflate(1.0),
				c -> c.canBeCollidedWith(player))) {
			AABB box = carpet.getBoundingBox();
			boolean over = feet.maxX > box.minX && feet.minX < box.maxX && feet.maxZ > box.minZ && feet.minZ < box.maxZ;
			double sunk = box.maxY - player.getY();

			if (over && sunk > 0.0 && sunk < 0.7) {
				player.setPos(player.getX(), box.maxY, player.getZ());
				player.setDeltaMovement(player.getDeltaMovement().x, 0.0, player.getDeltaMovement().z);
				player.resetFallDistance();
				return;
			}
		}
	}

	private static Component hud(MagicCarpetEntity carpet, LocalPlayer player) {
		MutableComponent line = Component.empty();

		boolean pilot = carpet.getControllingPassenger() == player;
		boolean airborne = !carpet.onGround();

		if (shiftHeldTicks > 0 && airborne) {
			int filled = Math.min(10, shiftHeldTicks * 10 / MagicCarpetEntity.DISMOUNT_HOLD_TICKS);
			line.append(Component.translatable("hud.zacs_magic_carpet.hold_shift").withStyle(ChatFormatting.YELLOW))
					.append(bar(filled, 10, ChatFormatting.YELLOW));
			return line;
		}

		if (pilot) {
			double blocksPerSecond = carpet.physics.velocityLength() * 20.0;
			int filled = (int) Math.round(Math.min(1.0, carpet.physics.speed / com.zacmods.magiccarpet.entity.CarpetPhysics.MAX_SPEED) * SPEED_BARS);
			ChatFormatting color = carpet.physics.speed > com.zacmods.magiccarpet.entity.CarpetPhysics.MAX_SPEED ? ChatFormatting.LIGHT_PURPLE : ChatFormatting.AQUA;
			line.append(bar(Math.max(0, filled), SPEED_BARS, color))
					.append(Component.literal(String.format(" %d b/s", Math.round(blocksPerSecond))).withStyle(ChatFormatting.WHITE));
		}

		ItemStack stack = carpet.getCarpetStack();
		if (!stack.isEmpty() && stack.isDamageableItem()) {
			int left = stack.getMaxDamage() - 1 - stack.getDamageValue();
			int percent = (int) Math.round(100.0 * left / (stack.getMaxDamage() - 1));
			if (carpet.isFrayed()) {
				line.append(Component.literal("  ")).append(Component.translatable("hud.zacs_magic_carpet.frayed").withStyle(ChatFormatting.RED));
			} else if (percent <= 15) {
				line.append(Component.literal(String.format("  %d%%", percent)).withStyle(ChatFormatting.RED));
			}
		}

		return line;
	}

	private static Component bar(int filled, int total, ChatFormatting color) {
		return Component.literal("|".repeat(filled)).withStyle(color)
				.append(Component.literal("|".repeat(Math.max(0, total - filled))).withStyle(ChatFormatting.DARK_GRAY));
	}
}
