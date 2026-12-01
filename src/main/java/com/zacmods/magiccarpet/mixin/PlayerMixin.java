package com.zacmods.magiccarpet.mixin;

import net.minecraft.world.entity.player.Player;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import com.zacmods.magiccarpet.entity.MagicCarpetEntity;

/** In mid-air, getting off a magic carpet needs Shift held for a second, so a tap can't drop you. */
@Mixin(Player.class)
public abstract class PlayerMixin {
	@Inject(method = "wantsToStopRiding", at = @At("HEAD"), cancellable = true)
	private void zacs_magic_carpet$holdToDismount(CallbackInfoReturnable<Boolean> cir) {
		Player self = (Player) (Object) this;
		if (!(self.getVehicle() instanceof MagicCarpetEntity carpet)) {
			return;
		}

		// Only the server decides when you get off. If your game decided on its own (it can see the carpet a moment
		// ahead of the server), the two could disagree and leave you "glued" to the carpet, bouncing.
		if (self.level().isClientSide() || !carpet.allowsDismount(self)) {
			cir.setReturnValue(false);
		}
	}
}
