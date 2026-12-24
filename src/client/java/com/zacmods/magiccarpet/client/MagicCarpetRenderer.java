package com.zacmods.magiccarpet.client;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;

import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.EntityRenderer;
import net.minecraft.client.renderer.entity.EntityRendererProvider;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.state.CameraRenderState;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.item.component.DyedItemColor;

import com.zacmods.magiccarpet.MagicCarpet;
import com.zacmods.magiccarpet.entity.CarpetPhysics;
import com.zacmods.magiccarpet.entity.MagicCarpetEntity;

/** Draws the carpet twice: the dyed weave, then the gold trim and tassels on top (undyed). */
public class MagicCarpetRenderer extends EntityRenderer<MagicCarpetEntity, MagicCarpetRenderState> {
	private static final ResourceLocation BASE_TEXTURE = MagicCarpet.id("textures/entity/magic_carpet.png");
	private static final ResourceLocation TRIM_TEXTURE = MagicCarpet.id("textures/entity/magic_carpet_trim.png");

	private final MagicCarpetModel model;

	public MagicCarpetRenderer(EntityRendererProvider.Context context) {
		super(context);
		this.model = new MagicCarpetModel(context.bakeLayer(MagicCarpetModel.LAYER));
		this.shadowRadius = 0.7F;
	}

	@Override
	public MagicCarpetRenderState createRenderState() {
		return new MagicCarpetRenderState();
	}

	@Override
	public void extractRenderState(MagicCarpetEntity entity, MagicCarpetRenderState state, float partialTicks) {
		super.extractRenderState(entity, state, partialTicks);
		state.yRot = entity.getYRot(partialTicks);
		state.hurtTime = entity.getHurtTime() - partialTicks;
		state.hurtDir = entity.getHurtDir();
		state.damageTime = Math.max(entity.getDamage() - partialTicks, 0.0F);

		double dx = entity.getX() - entity.xo;
		double dy = entity.getY() - entity.yo;
		double dz = entity.getZ() - entity.zo;
		double speed = Math.sqrt(dx * dx + dy * dy + dz * dz);
		state.speedFraction = (float) Math.min(1.0, speed / CarpetPhysics.MAX_SPEED);

		ItemStack stack = entity.getCarpetStack();
		state.color = DyedItemColor.getOrDefault(stack, MagicCarpet.DEFAULT_COLOR);
		state.frayed = entity.isFrayed();
		state.segmentAlpha = seeThroughAlphas(entity, state, partialTicks);
	}

	/**
	 * When you ride the carpet in first person, the strips your line of sight passes through fade, so you can see the
	 * ground below. Strips away from where you're looking stay solid. Returns null when nothing needs to fade.
	 */
	private static float[] seeThroughAlphas(MagicCarpetEntity entity, MagicCarpetRenderState state, float partialTicks) {
		Minecraft minecraft = Minecraft.getInstance();
		Entity camera = minecraft.getCameraEntity();
		if (camera == null || camera.getVehicle() != entity || !minecraft.options.getCameraType().isFirstPerson()) {
			return null;
		}

		Vec3 eye = camera.getEyePosition(partialTicks);
		Vec3 view = camera.getViewVector(partialTicks);

		double cx = Mth.lerp(partialTicks, entity.xo, entity.getX());
		double cy = Mth.lerp(partialTicks, entity.yo, entity.getY()) + 0.16;
		double cz = Mth.lerp(partialTicks, entity.zo, entity.getZ());
		double yaw = Math.toRadians(state.yRot);
		double forwardX = -Math.sin(yaw);
		double forwardZ = Math.cos(yaw);
		double acrossX = Math.cos(yaw);
		double acrossZ = Math.sin(yaw);

		float[] alphas = state.segmentAlpha != null && state.segmentAlpha.length == MagicCarpetModel.SEGMENTS
				? state.segmentAlpha : new float[MagicCarpetModel.SEGMENTS];
		boolean anyFaded = false;

		for (int i = 0; i < MagicCarpetModel.SEGMENTS; i++) {
			// Strip centre along the carpet, in blocks (the model's +Z points backwards).
			double along = (-16.0 + i * MagicCarpetModel.SEGMENT_LENGTH + MagicCarpetModel.SEGMENT_LENGTH / 2.0) / 16.0;
			double bestAngle = Math.PI;

			for (double across = -0.7; across <= 0.71; across += 0.35) {
				double px = cx - forwardX * along + acrossX * across - eye.x;
				double py = cy - eye.y;
				double pz = cz - forwardZ * along + acrossZ * across - eye.z;
				double length = Math.sqrt(px * px + py * py + pz * pz);
				if (length < 1.0E-4) {
					continue;
				}

				double cos = (px * view.x + py * view.y + pz * view.z) / length;
				bestAngle = Math.min(bestAngle, Math.acos(Math.max(-1.0, Math.min(1.0, cos))));
			}

			// Within 22 degrees of your line of sight: mostly see-through. Beyond 46 degrees: solid.
			double t = (Math.toDegrees(bestAngle) - 22.0) / (46.0 - 22.0);
			t = Math.max(0.0, Math.min(1.0, t));
			double smooth = t * t * (3.0 - 2.0 * t);
			alphas[i] = (float) (0.2 + 0.8 * smooth);
			anyFaded |= alphas[i] < 0.99F;
		}

		return anyFaded ? alphas : null;
	}

	@Override
	public void submit(MagicCarpetRenderState state, PoseStack poseStack, SubmitNodeCollector collector, CameraRenderState camera) {
		poseStack.pushPose();
		poseStack.translate(0.0F, 0.125F, 0.0F);
		poseStack.mulPose(Axis.YP.rotationDegrees(180.0F - state.yRot));

		if (state.hurtTime > 0.0F) {
			float wobble = Mth.sin(state.hurtTime) * state.hurtTime * state.damageTime / 10.0F * state.hurtDir;
			poseStack.mulPose(Axis.XP.rotationDegrees(wobble));
		}

		poseStack.scale(-1.0F, -1.0F, 1.0F);
		this.model.setupAnim(state);

		int color = 0xFF000000 | (state.color & 0xFFFFFF);
		if (state.frayed) {
			color = 0xFF000000 | darken(state.color, 0.65F);
		}

		if (state.segmentAlpha == null) {
			state.onlySegment = -1;
			collector.order(0).submitModel(this.model, state, poseStack, RenderType.entityCutoutNoCull(BASE_TEXTURE),
					state.lightCoords, OverlayTexture.NO_OVERLAY, color, null, state.outlineColor, null);
			liftTrim(poseStack);
			collector.order(1).submitModel(this.model, state, poseStack, RenderType.entityCutoutNoCull(TRIM_TEXTURE),
					state.lightCoords, OverlayTexture.NO_OVERLAY, 0xFFFFFFFF, null, state.outlineColor, null);
			poseStack.popPose();
		} else {
			submitStripByStrip(state, poseStack, collector, color);
		}

		poseStack.popPose();
		super.submit(state, poseStack, collector, camera);
	}

	/** Draws each strip on its own, so the ones under your gaze can be see-through. */
	private void submitStripByStrip(MagicCarpetRenderState state, PoseStack poseStack, SubmitNodeCollector collector, int color) {
		if (state.segmentViews == null) {
			state.segmentViews = new MagicCarpetRenderState[MagicCarpetModel.SEGMENTS];
			for (int i = 0; i < MagicCarpetModel.SEGMENTS; i++) {
				state.segmentViews[i] = new MagicCarpetRenderState();
			}
		}

		for (int i = 0; i < MagicCarpetModel.SEGMENTS; i++) {
			MagicCarpetRenderState strip = state.segmentViews[i];
			strip.ageInTicks = state.ageInTicks;
			strip.speedFraction = state.speedFraction;
			strip.onlySegment = i;

			float alpha = state.segmentAlpha[i];
			if (alpha >= 0.99F) {
				collector.order(0).submitModel(this.model, strip, poseStack, RenderType.entityCutoutNoCull(BASE_TEXTURE),
						state.lightCoords, OverlayTexture.NO_OVERLAY, color, null, state.outlineColor, null);
				liftTrim(poseStack);
				collector.order(1).submitModel(this.model, strip, poseStack, RenderType.entityCutoutNoCull(TRIM_TEXTURE),
						state.lightCoords, OverlayTexture.NO_OVERLAY, 0xFFFFFFFF, null, state.outlineColor, null);
				poseStack.popPose();
			} else {
				int alphaBits = Math.round(alpha * 255.0F) << 24;
				collector.order(0).submitModel(this.model, strip, poseStack, RenderType.entityTranslucent(BASE_TEXTURE),
						state.lightCoords, OverlayTexture.NO_OVERLAY, alphaBits | (color & 0xFFFFFF), null, state.outlineColor, null);
				liftTrim(poseStack);
				collector.order(1).submitModel(this.model, strip, poseStack, RenderType.entityTranslucent(TRIM_TEXTURE),
						state.lightCoords, OverlayTexture.NO_OVERLAY, alphaBits | 0xFFFFFF, null, state.outlineColor, null);
				poseStack.popPose();
			}
		}
	}

	/**
	 * The gold trim used to sit at exactly the same depth as the weave, so whichever was drawn last won, and that
	 * order could change from one game session to the next (the "missing gold" bug). Now the trim is drawn after the
	 * weave and a hair above it, so it always shows. Pair with popPose().
	 */
	private static void liftTrim(PoseStack poseStack) {
		poseStack.pushPose();
		poseStack.translate(0.0F, -0.008F, 0.0F); // model space is upside down: this is 0.008 blocks up
	}

	private static int darken(int rgb, float factor) {
		int r = (int) (((rgb >> 16) & 0xFF) * factor);
		int g = (int) (((rgb >> 8) & 0xFF) * factor);
		int b = (int) ((rgb & 0xFF) * factor);
		return (r << 16) | (g << 8) | b;
	}
}
