package com.zacmods.magiccarpet.selftest;

import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.fml.loading.FMLEnvironment;

/**
 * Plays through the carpet's features automatically. Only compiled in with {@code gradle -Pselftest} (the GitHub
 * "Boot test" workflow does this), so it never goes in a released jar. Started from the mod's constructor.
 */
public final class SelfTest {
	private SelfTest() {
	}

	public static void start() {
		ServerSelfTest.register();
		if (FMLEnvironment.dist == Dist.CLIENT) {
			ClientSelfTest.register();
		}
	}
}
