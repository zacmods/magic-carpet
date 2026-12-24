package com.zacmods.magiccarpet;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import net.minecraft.ChatFormatting;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.Registries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.Rarity;
import net.minecraft.world.item.component.DyedItemColor;

import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.event.BuildCreativeModeTabContentsEvent;
import net.neoforged.neoforge.network.event.RegisterPayloadHandlersEvent;
import net.neoforged.neoforge.network.registration.PayloadRegistrar;
import net.neoforged.neoforge.registries.DeferredHolder;
import net.neoforged.neoforge.registries.DeferredItem;
import net.neoforged.neoforge.registries.DeferredRegister;

import com.zacmods.magiccarpet.entity.MagicCarpetEntity;
import com.zacmods.magiccarpet.item.MagicCarpetItem;
import com.zacmods.magiccarpet.net.CallCarpetPayload;
import com.zacmods.magiccarpet.net.CarpetCrashPayload;

@Mod(MagicCarpet.MOD_ID)
public class MagicCarpet {
	public static final String MOD_ID = "zacs_magic_carpet";
	public static final Logger LOGGER = LoggerFactory.getLogger("Magic Carpet");

	public static final int DURABILITY = 1250;
	/** Carpet colors in dye order, using Minecraft's own dye colors. */
	public static final int[] COLORS = {
			0xF9FFFE, 0xF9801D, 0xC74EBD, 0x3AB3DA, 0xFED83D, 0x80C71F, 0xF38BAA, 0x474F52,
			0x9D9D97, 0x169C9C, 0x8932B8, 0x3C44AA, 0x835432, 0x5E7C16, 0xB02E26, 0x1D1D21
	};
	public static final int DEFAULT_COLOR = 0xB02E26;
	/** Names matching {@link #COLORS}, as used in Minecraft's own "color.minecraft.*" translations. */
	public static final String[] COLOR_NAMES = {
			"white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
			"light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"
	};

	/** The dye name for a carpet color, or the closest one for a mixed color. */
	public static String closestColorName(int rgb) {
		int best = 0;
		long bestDistance = Long.MAX_VALUE;
		for (int i = 0; i < COLORS.length; i++) {
			long dr = ((COLORS[i] >> 16) & 0xFF) - ((rgb >> 16) & 0xFF);
			long dg = ((COLORS[i] >> 8) & 0xFF) - ((rgb >> 8) & 0xFF);
			long db = (COLORS[i] & 0xFF) - (rgb & 0xFF);
			long distance = dr * dr + dg * dg + db * db;
			if (distance < bestDistance) {
				bestDistance = distance;
				best = i;
			}
		}

		return COLOR_NAMES[best];
	}

	public static boolean isExactDyeColor(int rgb) {
		for (int color : COLORS) {
			if (color == (rgb & 0xFFFFFF)) {
				return true;
			}
		}

		return false;
	}

	private static final DeferredRegister<EntityType<?>> ENTITY_TYPES = DeferredRegister.create(Registries.ENTITY_TYPE, MOD_ID);
	private static final DeferredRegister.Items ITEMS = DeferredRegister.createItems(MOD_ID);

	public static final ResourceKey<EntityType<?>> CARPET_ENTITY_KEY = ResourceKey.create(Registries.ENTITY_TYPE, id("magic_carpet"));
	public static final DeferredHolder<EntityType<?>, EntityType<MagicCarpetEntity>> MAGIC_CARPET_ENTITY =
			ENTITY_TYPES.register("magic_carpet", () -> EntityType.Builder
					.<MagicCarpetEntity>of(MagicCarpetEntity::new, MobCategory.MISC)
					.sized(MagicCarpetEntity.WIDTH, MagicCarpetEntity.HEIGHT)
					.clientTrackingRange(10)
					.build(CARPET_ENTITY_KEY));

	public static final ResourceKey<Item> CARPET_ITEM_KEY = ResourceKey.create(Registries.ITEM, id("magic_carpet"));
	public static final DeferredItem<MagicCarpetItem> MAGIC_CARPET_ITEM =
			ITEMS.register("magic_carpet", () -> new MagicCarpetItem(new Item.Properties()
					.setId(CARPET_ITEM_KEY)
					.stacksTo(1)
					.durability(DURABILITY)
					.repairable(Items.PHANTOM_MEMBRANE)
					.enchantable(15)
					.rarity(Rarity.UNCOMMON)));

	public static ResourceLocation id(String path) {
		return ResourceLocation.fromNamespaceAndPath(MOD_ID, path);
	}

	public MagicCarpet(IEventBus modBus) {
		ENTITY_TYPES.register(modBus);
		ITEMS.register(modBus);
		modBus.addListener(MagicCarpet::addToCreativeTab);
		modBus.addListener(MagicCarpet::registerPayloads);

		LOGGER.info("Magic Carpet ready");
	}

	private static void addToCreativeTab(BuildCreativeModeTabContentsEvent event) {
		if (!event.getTabKey().equals(CreativeModeTabs.TOOLS_AND_UTILITIES)) {
			return;
		}

		for (int color : COLORS) {
			ItemStack stack = new ItemStack(MAGIC_CARPET_ITEM.get());
			stack.set(DataComponents.DYED_COLOR, new DyedItemColor(color));
			event.accept(stack);
		}
	}

	private static void registerPayloads(RegisterPayloadHandlersEvent event) {
		PayloadRegistrar registrar = event.registrar("1");

		registrar.playToServer(CallCarpetPayload.TYPE, CallCarpetPayload.CODEC, (payload, context) -> {
			if (context.player() instanceof ServerPlayer player) {
				callCarpet(player);
			}
		});

		registrar.playToServer(CarpetCrashPayload.TYPE, CarpetCrashPayload.CODEC, (payload, context) -> {
			if (context.player().getVehicle() instanceof MagicCarpetEntity carpet) {
				carpet.onPilotCrash(context.player(), payload.speed());
			}
		});
	}

	/** The C key: bring the nearest parked carpet with Loyalty back to its owner. */
	static void callCarpet(ServerPlayer player) {
		if (player.isPassenger()) {
			return;
		}

		List<MagicCarpetEntity> carpets = player.level().getEntitiesOfClass(MagicCarpetEntity.class,
				player.getBoundingBox().inflate(MagicCarpetEntity.callRangeFor(3)),
				carpet -> carpet.isOwnedBy(player) && carpet.getPassengers().isEmpty());

		if (carpets.isEmpty()) {
			player.displayClientMessage(Component.translatable("message.zacs_magic_carpet.call.none").withStyle(ChatFormatting.GRAY), true);
			return;
		}

		MagicCarpetEntity best = null;
		double bestDistance = Double.MAX_VALUE;
		boolean anyLoyal = false;

		for (MagicCarpetEntity carpet : carpets) {
			int loyalty = carpet.getLoyaltyLevel();
			if (loyalty <= 0) {
				continue;
			}

			anyLoyal = true;
			double distance = carpet.distanceTo(player);
			if (distance <= MagicCarpetEntity.callRangeFor(loyalty) && distance < bestDistance) {
				best = carpet;
				bestDistance = distance;
			}
		}

		if (best != null) {
			best.startReturning(player);
			player.displayClientMessage(Component.translatable("message.zacs_magic_carpet.call.coming").withStyle(ChatFormatting.AQUA), true);
		} else if (anyLoyal) {
			player.displayClientMessage(Component.translatable("message.zacs_magic_carpet.call.too_far").withStyle(ChatFormatting.GRAY), true);
		} else {
			player.displayClientMessage(Component.translatable("message.zacs_magic_carpet.call.no_loyalty").withStyle(ChatFormatting.GRAY), true);
		}
	}
}
