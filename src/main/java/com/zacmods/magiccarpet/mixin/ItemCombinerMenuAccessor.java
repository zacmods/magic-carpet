package com.zacmods.magiccarpet.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ItemCombinerMenu;

/** The player using an anvil, so {@link AnvilMenuMixin} can look enchantments up in their world's registries. */
@Mixin(ItemCombinerMenu.class)
public interface ItemCombinerMenuAccessor {
	@Accessor("player")
	Player zacs_magic_carpet$player();
}
