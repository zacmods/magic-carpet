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

import net.minecraft.network.protocol.common.custom.CustomPacketPayload;

import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.event.BuildCreativeModeTabContentsEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLEnvironment;
import net.minecraftforge.network.Channel;
import net.minecraftforge.network.ChannelBuilder;
import net.minecraftforge.network.PacketDistributor;
import net.minecraftforge.registries.DeferredRegister;
import net.minecraftforge.registries.RegistryObject;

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
	private static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Registries.ITEM, MOD_ID);

	public static final ResourceKey<EntityType<?>> CARPET_ENTITY_KEY = ResourceKey.create(Registries.ENTITY_TYPE, id("magic_carpet"));
	public static final RegistryObject<EntityType<MagicCarpetEntity>> MAGIC_CARPET_ENTITY =
			ENTITY_TYPES.register("magic_carpet", () -> EntityType.Builder
					.<MagicCarpetEntity>of(MagicCarpetEntity::new, MobCategory.MISC)
					.sized(MagicCarpetEntity.WIDTH, MagicCarpetEntity.HEIGHT)
					.clientTrackingRange(10)
					.build(CARPET_ENTITY_KEY));

	public static final ResourceKey<Item> CARPET_ITEM_KEY = ResourceKey.create(Registries.ITEM, id("magic_carpet"));
	public static final RegistryObject<MagicCarpetItem> MAGIC_CARPET_ITEM =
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

	/** The two messages the client sends: pressing the call key, and crashing into something while flying. */
	public static final Channel<CustomPacketPayload> CHANNEL = ChannelBuilder.named(id("main"))
			.networkProtocolVersion(1)
			.payloadChannel()
			.play()
			.serverbound()
			.addMain(CallCarpetPayload.TYPE, CallCarpetPayload.CODEC, (payload, context) -> {
				ServerPlayer player = context.getSender();
				if (player != null) {
					callCarpet(player);
				}
			})
			.addMain(CarpetCrashPayload.TYPE, CarpetCrashPayload.CODEC, (payload, context) -> {
				ServerPlayer player = context.getSender();
				if (player != null && player.getVehicle() instanceof MagicCarpetEntity carpet) {
					carpet.onPilotCrash(player, payload.speed());
				}
			})
			.build();

	/** Sends a message from this player's game to the server. */
	public static void sendToServer(CustomPacketPayload payload) {
		CHANNEL.send(payload, PacketDistributor.SERVER.noArg());
	}

	public MagicCarpet(FMLJavaModLoadingContext context) {
		var modBusGroup = context.getModBusGroup();
		ENTITY_TYPES.register(modBusGroup);
		ITEMS.register(modBusGroup);
		// Forge for 1.21.9 has no static BUS on mod-bus events yet; getBus works on both 1.21.9 and 1.21.10.
		BuildCreativeModeTabContentsEvent.getBus(modBusGroup).addListener(MagicCarpet::addToCreativeTab);

		if (FMLEnvironment.dist == Dist.CLIENT) {
			com.zacmods.magiccarpet.client.MagicCarpetClient.init(context);
		}

		startSelfTestIfPresent();
		LOGGER.info("Magic Carpet ready");
	}

	/** The automatic test is only compiled in for the GitHub boot test (gradle -Pselftest), never in a release. */
	private static void startSelfTestIfPresent() {
		try {
			Class.forName("com.zacmods.magiccarpet.selftest.SelfTest").getMethod("start").invoke(null);
		} catch (ClassNotFoundException notIncluded) {
			// A normal build.
		} catch (ReflectiveOperationException e) {
			throw new IllegalStateException("Couldn't start the self-test", e);
		}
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
