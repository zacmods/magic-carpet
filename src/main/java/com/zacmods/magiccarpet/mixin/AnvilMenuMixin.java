package com.zacmods.magiccarpet.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

import net.minecraft.core.Holder;
import net.minecraft.core.registries.Registries;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AnvilMenu;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.Enchantment;

import com.zacmods.magiccarpet.MagicCarpet;
import com.zacmods.magiccarpet.item.MagicCarpetItem;

/**
 * The anvil rules for a magic carpet. Everything else about the anvil is unchanged.
 * <ul>
 * <li>Which books fit: Unbreaking, Mending, Loyalty and the four Protections, and nothing else. (On Fabric and NeoForge
 * the item says this itself; Forge has no hook for it, so the anvil asks here.)</li>
 * <li>On armor the four Protections exclude each other. On a magic carpet they don't.</li>
 * </ul>
 */
@Mixin(AnvilMenu.class)
public abstract class AnvilMenuMixin {
	@WrapOperation(
			method = "createResult",
			at = @At(
					value = "INVOKE",
					target = "Lnet/minecraft/world/item/enchantment/Enchantment;canEnchant(Lnet/minecraft/world/item/ItemStack;)Z"
			)
	)
	private boolean zacs_magic_carpet$carpetEnchantments(Enchantment enchantment, ItemStack item, Operation<Boolean> original) {
		if (!item.is(MagicCarpet.MAGIC_CARPET_ITEM.get())) {
			return original.call(enchantment, item);
		}

		Player player = ((ItemCombinerMenuAccessor) this).zacs_magic_carpet$player();
		Holder<Enchantment> holder = player.registryAccess().lookupOrThrow(Registries.ENCHANTMENT).wrapAsHolder(enchantment);
		return MagicCarpetItem.isAllowed(holder);
	}

	@WrapOperation(
			method = "createResult",
			at = @At(
					value = "INVOKE",
					target = "Lnet/minecraft/world/item/enchantment/Enchantment;areCompatible(Lnet/minecraft/core/Holder;Lnet/minecraft/core/Holder;)Z"
			)
	)
	private boolean zacs_magic_carpet$protectionsStack(Holder<Enchantment> first, Holder<Enchantment> second, Operation<Boolean> original) {
		ItemStack left = ((AnvilMenu) (Object) this).getSlot(0).getItem();
		if (left.is(MagicCarpet.MAGIC_CARPET_ITEM.get()) && !first.equals(second)
				&& MagicCarpetItem.isProtection(first) && MagicCarpetItem.isProtection(second)) {
			return true;
		}

		return original.call(first, second);
	}
}
